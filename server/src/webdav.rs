//! WebDAV 文件上传。
//!
//! WebDAV 的核心操作就是标准 HTTP：
//!   - PUT   上传/覆盖文件
//!   - MKCOL 创建目录（已存在返回 405，视为成功）
//!
//! 因此不需要引入专门的 WebDAV crate，直接用 reqwest 即可。
//! 下载完成后由 download_manager 调用 `upload_file` 把 IPA 推到远端。

use std::path::Path;
use std::time::Duration;
use tokio::fs;
use tokio::io::AsyncReadExt;

/// Timeout for small WebDAV requests (PROPFIND / MKCOL).
const REQUEST_TIMEOUT: Duration = Duration::from_secs(60);
/// Short timeout for existence probes (HEAD / PROPFIND Depth:0).
const EXISTENCE_CHECK_TIMEOUT: Duration = Duration::from_secs(15);
/// Short timeout for non-blocking directory status checks on artifact listing.
const QUICK_LIST_TIMEOUT: Duration = Duration::from_secs(5);
/// Base timeout for uploads; `upload_timeout` adds time proportional to the file size.
const UPLOAD_BASE_TIMEOUT: Duration = Duration::from_secs(300);
/// Slowest sustained upload rate tolerated before an upload is considered stalled.
const UPLOAD_MIN_BYTES_PER_SEC: u64 = 128 * 1024;
const UPLOAD_READ_CHUNK: usize = 256 * 1024;
/// Tolerance for same-version IPA size difference across accounts (different sinf/iTunesMetadata).
const SAME_VERSION_SIZE_TOLERANCE_BYTES: u64 = 64 * 1024;

thread_local! {
    // Actix runs one single-threaded runtime per worker; a per-thread client reuses pooled
    // connections without driving them from another worker's runtime.
    static HTTP_CLIENT: reqwest::Client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
}

fn upload_timeout(file_size: u64) -> Duration {
    UPLOAD_BASE_TIMEOUT + Duration::from_secs(file_size / UPLOAD_MIN_BYTES_PER_SEC)
}

/// WebDAV 上传配置（从数据库 WebDAVConfig 映射而来）。
#[derive(Debug, Clone)]
pub struct WebDAVTarget {
    pub url: String,
    pub username: String,
    pub password: String,
    pub remote_path: String,
}

impl WebDAVTarget {
    /// 构建带 Basic Auth 的 reqwest RequestBuilder。
    fn request(&self, method: reqwest::Method, url: &str) -> reqwest::RequestBuilder {
        let mut req = HTTP_CLIENT
            .with(|client| client.request(method, url))
            .timeout(REQUEST_TIMEOUT);
        if !self.username.is_empty() {
            req = req.basic_auth(&self.username, Some(&self.password));
        }
        req
    }

    fn build_url(&self, extra_segment: Option<&str>) -> String {
        if let Ok(mut parsed) = reqwest::Url::parse(self.url.trim()) {
            if let Ok(mut segments) = parsed.path_segments_mut() {
                segments.pop_if_empty();
                for seg in self.remote_path.split('/').filter(|s| !s.is_empty()) {
                    segments.push(seg);
                }
                if let Some(filename) = extra_segment {
                    segments.push(filename);
                }
            }
            return parsed.to_string();
        }

        let base = self.url.trim().trim_end_matches('/');
        let remote = self.remote_path.trim_matches('/');
        match (remote.is_empty(), extra_segment) {
            (true, None) => base.to_string(),
            (true, Some(filename)) => format!("{}/{}", base, filename),
            (false, None) => format!("{}/{}", base, remote),
            (false, Some(filename)) => format!("{}/{}/{}", base, remote, filename),
        }
    }

    /// 拼接最终上传 URL：base_url + remote_path + filename（逐段安全编码中文与特殊字符）
    pub fn file_url(&self, filename: &str) -> String {
        self.build_url(Some(filename))
    }

    pub fn dir_url(&self) -> String {
        self.build_url(None)
    }

    /// 脱敏后的目录 URL，用于持久化记录与当前 WebDAV 目标比对。
    pub fn display_dir_url(&self) -> String {
        sanitize_url_for_display(&self.dir_url())
    }

    /// 脱敏后的目标文件 URL。
    pub fn display_file_url(&self, filename: &str) -> String {
        sanitize_url_for_display(&self.file_url(filename))
    }
}

/// WebDAV 上传结果（包含是否因远端已存在同版本而快速跳过）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WebDAVUploadOutcome {
    pub remote_url: String,
    pub skipped: bool,
}

/// 移除 URL 中可能嵌入的 userinfo，避免凭据进入日志或前端响应。
pub fn sanitize_url_for_display(raw: &str) -> String {
    if let Ok(mut parsed) = reqwest::Url::parse(raw) {
        if !parsed.username().is_empty() || parsed.password().is_some() {
            let _ = parsed.set_username("");
            let _ = parsed.set_password(None);
        }
        return parsed.to_string();
    }
    raw.to_string()
}

/// WebDAV 上传错误。
#[derive(Debug)]
pub struct WebDAVError(pub String);

impl std::fmt::Display for WebDAVError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl std::error::Error for WebDAVError {}

/// 测试 WebDAV 连接：对 remote_path 目录发 PROPFIND（深度 0）。
/// 返回 Ok 表示目录可达且凭据有效。
pub async fn test_connection(target: &WebDAVTarget) -> Result<(), WebDAVError> {
    let url = target.dir_url();

    let resp = target
        .request(reqwest::Method::from_bytes(b"PROPFIND").unwrap(), &url)
        .header("Depth", "0")
        .header("Content-Type", "application/xml; charset=utf-8")
        .body(
            r#"<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><displayname/></prop></propfind>"#,
        )
        .send()
        .await
        .map_err(|e| WebDAVError(format!("连接失败: {}", e)))?;

    let status = resp.status().as_u16();
    // 207 Multi-Status = 成功; 200 某些实现也返回
    if status == 207 || status == 200 {
        return Ok(());
    }
    if status == 401 || status == 403 {
        return Err(WebDAVError("认证失败：用户名或密码错误".to_string()));
    }
    if status == 404 {
        return Err(WebDAVError(format!(
            "目录不存在: {}（HTTP 404）",
            target.remote_path
        )));
    }
    let text = resp.text().await.unwrap_or_default();
    Err(WebDAVError(format!(
        "服务器返回异常状态: {} {}",
        status,
        text.chars().take(200).collect::<String>()
    )))
}

/// 保持干净规范的 IPA 文件名（如 `iSH-1.3.2@app.ish.iSH.ipa`、`香色闺阁-2.56.1@com.appbox.StandarReader.ipa`），
/// 不注入本地执行 UUID，确保 WebDAV 远端命名一致且支持同版本快速跳过。
pub fn remote_filename(local_path: &Path) -> Result<String, WebDAVError> {
    let filename = local_path
        .file_name()
        .and_then(|name| name.to_str())
        .map(str::trim)
        .filter(|name| !name.is_empty() && *name != "." && *name != "..")
        .ok_or_else(|| WebDAVError("无法解析文件名".to_string()))?;

    if filename.len() <= 255 {
        return Ok(filename.to_string());
    }

    // 超长文件名防越界：保留 @bundle_id.ipa 或 .ipa 后缀，仅按 UTF-8 字符边界截断展示名前缀
    let suffix = if filename.ends_with(".ipa") {
        filename
            .rsplit_once('@')
            .filter(|(display, _)| !display.is_empty())
            .map(|(display, _)| &filename[display.len()..])
            .unwrap_or(".ipa")
    } else {
        ""
    };
    let display = &filename[..filename.len() - suffix.len()];
    let budget = 255usize
        .checked_sub(suffix.len())
        .filter(|&b| b > 0)
        .ok_or_else(|| WebDAVError("IPA 文件名后缀过长，超出 255 字节限制".to_string()))?;
    let mut end = display.len().min(budget);
    while end > 0 && !display.is_char_boundary(end) {
        end -= 1;
    }
    let prefix = display[..end].trim_end_matches(['_', '-', '.']);
    if prefix.is_empty() {
        return Err(WebDAVError("无法生成合法的 WebDAV 文件名".to_string()));
    }
    Ok(format!("{}{}", prefix, suffix))
}

fn remote_size_matches_local(remote_size: Option<u64>, local_size: u64) -> bool {
    match remote_size {
        Some(remote) => {
            if local_size == 0 {
                return remote == 0;
            }
            if remote == local_size {
                return true;
            }
            // 同版本不同账号的 IPA 因 sinf / iTunesMetadata 略有几 KB 差异，视为同版本已备份；
            // 中断导致的半截残片远小于本地体积，不会被误跳过。
            remote > 0
                && remote.abs_diff(local_size) <= SAME_VERSION_SIZE_TOLERANCE_BYTES
                && remote.saturating_mul(100) >= local_size.saturating_mul(98)
        }
        None => local_size > 0,
    }
}

fn propfind_status_is_success(status_text: &str) -> bool {
    let trimmed = status_text.trim();
    match trimmed.split_whitespace().nth(1) {
        Some(code) => {
            code.len() == 3 && code.starts_with('2') && code.bytes().all(|b| b.is_ascii_digit())
        }
        None => false,
    }
}

/// 解析单文件 PROPFIND Depth:0 响应，返回 `Ok(Some((is_collection, getcontentlength)))`。
/// 若 XML 损坏、为空、或不含任何 2xx `<propstat>` 状态，则返回 `Err` 或 `Ok(None)`，避免误判已存在。
fn parse_propfind_single_file(xml: &str) -> Result<Option<(bool, Option<u64>)>, WebDAVError> {
    use quick_xml::events::Event;
    use quick_xml::Reader;

    if xml.trim().is_empty() {
        return Ok(None);
    }

    let mut reader = Reader::from_str(xml);
    reader.trim_text(true);

    let mut buf = Vec::new();
    let mut depth: usize = 0;
    let mut in_response = false;
    let mut in_propstat = false;
    let mut in_prop = false;
    let mut in_content_length = false;
    let mut in_status = false;

    let mut propstat_is_collection = false;
    let mut propstat_content_length: Option<u64> = None;
    let mut propstat_status_ok = false;

    let mut found_ok_propstat = false;
    let mut is_collection = false;
    let mut content_length: Option<u64> = None;

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) => {
                depth += 1;
                match e.name().local_name().as_ref() {
                    b"response" => in_response = true,
                    b"propstat" if in_response => {
                        in_propstat = true;
                        propstat_is_collection = false;
                        propstat_content_length = None;
                        propstat_status_ok = false;
                    }
                    b"prop" if in_propstat => in_prop = true,
                    b"collection" if in_prop => propstat_is_collection = true,
                    b"getcontentlength" if in_prop => in_content_length = true,
                    b"status" if in_propstat => in_status = true,
                    _ => {}
                }
            }
            Ok(Event::Empty(ref e)) => {
                if in_prop && e.name().local_name().as_ref() == b"collection" {
                    propstat_is_collection = true;
                }
            }
            Ok(Event::Text(ref e)) => {
                if in_content_length {
                    if let Ok(text) = e.unescape() {
                        if let Ok(parsed) = text.trim().parse::<u64>() {
                            propstat_content_length = Some(parsed);
                        }
                    }
                } else if in_status {
                    if let Ok(text) = e.unescape() {
                        if propfind_status_is_success(&text) {
                            propstat_status_ok = true;
                        }
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                depth = match depth.checked_sub(1) {
                    Some(next) => next,
                    None => {
                        return Err(WebDAVError("PROPFIND 响应 XML 标签不匹配".to_string()));
                    }
                };
                match e.name().local_name().as_ref() {
                    b"getcontentlength" => in_content_length = false,
                    b"status" => in_status = false,
                    b"prop" => in_prop = false,
                    b"propstat" => {
                        if propstat_status_ok {
                            found_ok_propstat = true;
                            if propstat_is_collection {
                                is_collection = true;
                            }
                            if propstat_content_length.is_some() {
                                content_length = propstat_content_length;
                            }
                        }
                        in_propstat = false;
                        in_prop = false;
                        in_content_length = false;
                        in_status = false;
                    }
                    b"response" => {
                        in_response = false;
                        in_propstat = false;
                        in_prop = false;
                        in_content_length = false;
                        in_status = false;
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => {
                if depth != 0 {
                    return Err(WebDAVError("PROPFIND 响应 XML 未闭合".to_string()));
                }
                break;
            }
            Err(e) => {
                return Err(WebDAVError(format!("解析 PROPFIND 响应失败: {}", e)));
            }
            _ => {}
        }
        buf.clear();
    }

    if found_ok_propstat {
        Ok(Some((is_collection, content_length)))
    } else {
        Ok(None)
    }
}

/// 快速探测 WebDAV 远端是否已存在同版本文件。
/// 优先发 HEAD；若服务端不支持 HEAD（405/501）则回退 PROPFIND Depth:0。
/// 返回 `Ok(Some(display_url))` 表示远端已存在且大小匹配，可直接跳过 PUT。
pub async fn check_remote_file_exists(
    target: &WebDAVTarget,
    filename: &str,
    local_size: u64,
) -> Result<Option<String>, WebDAVError> {
    let file_url = target.file_url(filename);
    let display_url = sanitize_url_for_display(&file_url);

    let head_resp = target
        .request(reqwest::Method::HEAD, &file_url)
        .timeout(EXISTENCE_CHECK_TIMEOUT)
        .send()
        .await;

    match head_resp {
        Ok(resp) => {
            let status = resp.status().as_u16();
            if status == 200 {
                let remote_size = resp
                    .headers()
                    .get(reqwest::header::CONTENT_LENGTH)
                    .and_then(|v| v.to_str().ok())
                    .and_then(|s| s.trim().parse::<u64>().ok());
                if remote_size_matches_local(remote_size, local_size) {
                    return Ok(Some(display_url));
                }
                return Ok(None);
            }
            if status == 404 {
                return Ok(None);
            }
            if status == 401 || status == 403 {
                return Err(WebDAVError("认证失败：用户名或密码错误".to_string()));
            }
            if status != 405 && status != 501 {
                return Ok(None);
            }
        }
        Err(_) => {
            // 网络探测异常时不阻断后续真实 PUT，由 PUT 统一返回错误
            return Ok(None);
        }
    }

    // 回退 PROPFIND Depth:0（针对不支持 HEAD 的 WebDAV 实现）
    let prop_resp = target
        .request(
            reqwest::Method::from_bytes(b"PROPFIND").unwrap(),
            &file_url,
        )
        .timeout(EXISTENCE_CHECK_TIMEOUT)
        .header("Depth", "0")
        .header("Content-Type", "application/xml; charset=utf-8")
        .body(
            r#"<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><getcontentlength/><resourcetype/></prop></propfind>"#,
        )
        .send()
        .await;

    if let Ok(resp) = prop_resp {
        let status = resp.status().as_u16();
        if status == 401 || status == 403 {
            return Err(WebDAVError("认证失败：用户名或密码错误".to_string()));
        }
        if status == 207 || status == 200 {
            let xml = match resp.text().await {
                Ok(body) => body,
                Err(_) => return Ok(None),
            };
            if let Ok(Some((is_collection, remote_size))) = parse_propfind_single_file(&xml) {
                if !is_collection && remote_size_matches_local(remote_size, local_size) {
                    return Ok(Some(display_url));
                }
            }
        }
    }

    Ok(None)
}

/// 上传本地文件到 WebDAV。
/// 若远端已存在同版本文件则快速跳过；否则自动创建目标目录（MKCOL），然后 PUT 文件。
/// 返回上传后的完整 URL（不含凭据）及是否跳过标志。
pub async fn upload_file(
    target: &WebDAVTarget,
    local_path: &Path,
) -> Result<WebDAVUploadOutcome, WebDAVError> {
    upload_file_with_progress(target, local_path, |_, _| {}).await
}

/// 上传本地文件到 WebDAV，并按分块流式上报 `(uploaded_bytes, total_bytes)` 进度。
/// 上传前先探测远端同名同版本文件，若已存在则快速跳过。
pub async fn upload_file_with_progress<F>(
    target: &WebDAVTarget,
    local_path: &Path,
    on_progress: F,
) -> Result<WebDAVUploadOutcome, WebDAVError>
where
    F: Fn(u64, u64) + Send + Sync + 'static,
{
    upload_file_with_options(target, local_path, true, on_progress).await
}

/// 当调用方已完成远端存在性探测时，直接执行 MKCOL + 流式 PUT，避免重复发 HEAD。
pub async fn upload_file_unchecked_with_progress<F>(
    target: &WebDAVTarget,
    local_path: &Path,
    on_progress: F,
) -> Result<WebDAVUploadOutcome, WebDAVError>
where
    F: Fn(u64, u64) + Send + Sync + 'static,
{
    upload_file_with_options(target, local_path, false, on_progress).await
}

async fn upload_file_with_options<F>(
    target: &WebDAVTarget,
    local_path: &Path,
    check_existing: bool,
    on_progress: F,
) -> Result<WebDAVUploadOutcome, WebDAVError>
where
    F: Fn(u64, u64) + Send + Sync + 'static,
{
    let filename = remote_filename(local_path)?;

    // 1. 打开本地文件获取体积
    let file = fs::File::open(local_path)
        .await
        .map_err(|e| WebDAVError(format!("无法读取本地文件: {}", e)))?;
    let metadata = file
        .metadata()
        .await
        .map_err(|e| WebDAVError(format!("无法获取文件信息: {}", e)))?;
    let file_size = metadata.len();

    // 2. 远端同版本快速跳过检查（避免重复备份）
    if check_existing {
        if let Some(existing_url) = check_remote_file_exists(target, &filename, file_size).await? {
            log::info!(
                "[webdav] remote already has {}, fast-skipping upload -> {}",
                filename,
                existing_url
            );
            on_progress(file_size, file_size);
            return Ok(WebDAVUploadOutcome {
                remote_url: existing_url,
                skipped: true,
            });
        }
    }

    // 3. 确保目标目录存在（MKCOL，已存在不报错）
    let dir_url = target.dir_url();
    if !target.remote_path.trim_matches('/').is_empty() {
        let mkcol = target
            .request(reqwest::Method::from_bytes(b"MKCOL").unwrap(), &dir_url)
            .send()
            .await;
        if let Ok(resp) = mkcol {
            let s = resp.status().as_u16();
            // 201 created, 405 method not allowed (已存在), 301 ok — 都视为目录就绪
            if s != 201 && s != 405 && s != 301 && s != 200 {
                log::warn!(
                    "[webdav] MKCOL {} returned status {}, continuing with PUT",
                    sanitize_url_for_display(&dir_url),
                    s
                );
            }
        }
    }

    // 4. 以流的方式读取文件：多 GB 的 IPA 不应整体读入内存。
    on_progress(0, file_size);

    let body_stream = futures_util::stream::try_unfold(
        (file, 0u64, on_progress),
        move |(mut file, uploaded, on_progress)| async move {
            let mut buffer = vec![0u8; UPLOAD_READ_CHUNK];
            let read = file.read(&mut buffer).await?;
            if read == 0 {
                return Ok::<_, std::io::Error>(None);
            }
            buffer.truncate(read);
            let next_uploaded = uploaded.saturating_add(read as u64);
            on_progress(next_uploaded, file_size);
            Ok(Some((
                bytes::Bytes::from(buffer),
                (file, next_uploaded, on_progress),
            )))
        },
    );

    // 5. PUT 上传
    let file_url = target.file_url(&filename);
    let display_url = sanitize_url_for_display(&file_url);
    log::info!(
        "[webdav] uploading {} ({} bytes) -> {}",
        filename,
        file_size,
        display_url
    );

    let resp = target
        .request(reqwest::Method::PUT, &file_url)
        .timeout(upload_timeout(file_size))
        .header("Content-Type", "application/octet-stream")
        .header("Content-Length", file_size)
        .body(reqwest::Body::wrap_stream(body_stream))
        .send()
        .await
        .map_err(|e| WebDAVError(format!("上传请求失败: {}", e)))?;

    let status = resp.status().as_u16();
    // 200, 201, 204 = 成功
    if status == 200 || status == 201 || status == 204 {
        log::info!("[webdav] upload complete: {} -> {}", filename, display_url);
        return Ok(WebDAVUploadOutcome {
            remote_url: display_url,
            skipped: false,
        });
    }

    if status == 401 || status == 403 {
        return Err(WebDAVError("认证失败：用户名或密码错误".to_string()));
    }
    let body = resp.text().await.unwrap_or_default();
    Err(WebDAVError(format!(
        "上传失败: HTTP {} {}",
        status,
        body.chars().take(300).collect::<String>()
    )))
}

/// 从数据库配置构建 WebDAVTarget。
/// 如果未配置或 url 为空返回 None。
pub fn target_from_config(config: &crate::WebDAVConfig) -> Option<WebDAVTarget> {
    if config.url.trim().is_empty() {
        return None;
    }
    Some(WebDAVTarget {
        url: config.url.clone(),
        username: config.username.clone(),
        password: config.password.clone(),
        remote_path: config.remote_path.clone(),
    })
}

/// 目录条目
#[derive(Debug, Clone, serde::Serialize)]
pub struct DirEntry {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub size: Option<u64>,
}

/// 列出 WebDAV 目录内容（指定超时，供列表接口做快速状态核对）。
pub async fn list_directory_with_timeout(
    target: &WebDAVTarget,
    timeout: Duration,
) -> Result<Vec<DirEntry>, WebDAVError> {
    list_directory_inner(target, timeout, false).await
}

async fn list_directory_inner(
    target: &WebDAVTarget,
    timeout: Duration,
    empty_on_404: bool,
) -> Result<Vec<DirEntry>, WebDAVError> {
    let dir_url = target.dir_url();

    let resp = target
        .request(
            reqwest::Method::from_bytes(b"PROPFIND").unwrap(),
            &dir_url,
        )
        .timeout(timeout)
        .header("Depth", "1")
        .header("Content-Type", "application/xml; charset=utf-8")
        .body(
            r#"<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><resourcetype/><getcontentlength/></prop></propfind>"#,
        )
        .send()
        .await
        .map_err(|e| WebDAVError(format!("PROPFIND 请求失败: {}", e)))?;

    let status = resp.status().as_u16();
    if status == 404 && empty_on_404 {
        return Ok(Vec::new());
    }
    if status != 207 && status != 200 {
        let body = resp.text().await.unwrap_or_default();
        return Err(WebDAVError(format!(
            "服务器返回异常状态: {} {}",
            status,
            body.chars().take(200).collect::<String>()
        )));
    }

    let body = resp
        .text()
        .await
        .map_err(|e| WebDAVError(format!("读取响应失败: {}", e)))?;

    parse_propfind_response(&body, &dir_url)
}

/// 快速列出 WebDAV 目录内容（短超时 5s，避免慢网阻塞本地库列表；404 视为目录为空）。
pub async fn list_directory_quick(target: &WebDAVTarget) -> Result<Vec<DirEntry>, WebDAVError> {
    list_directory_inner(target, QUICK_LIST_TIMEOUT, true).await
}

/// 列出 WebDAV 目录内容。
/// 对目标 URL 发 PROPFIND Depth:1，解析返回的 XML 提取 href 和资源类型。
/// 过滤掉自身（href == dir_url 或 href == dir_url/），只返回子条目。
pub async fn list_directory(target: &WebDAVTarget) -> Result<Vec<DirEntry>, WebDAVError> {
    list_directory_with_timeout(target, REQUEST_TIMEOUT).await
}

/// 解析 PROPFIND 响应的 XML，提取目录条目。
fn parse_propfind_response(xml: &str, base_url: &str) -> Result<Vec<DirEntry>, WebDAVError> {
    use quick_xml::events::Event;
    use quick_xml::Reader;

    let mut reader = Reader::from_str(xml);
    reader.trim_text(true);

    let base_path = extract_url_path(base_url);

    let mut entries: Vec<DirEntry> = Vec::new();
    let mut current_href: Option<String> = None;
    let mut is_collection = false;
    let mut content_length: Option<u64> = None;
    let mut in_propstat = false;
    let mut in_prop = false;
    let mut in_href = false;
    let mut in_status = false;
    let mut in_content_length = false;
    let mut status_is_200 = false;
    let mut saw_status = false;
    let mut prop_has_collection = false;
    let mut prop_content_length: Option<u64> = None;
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) | Ok(Event::Empty(ref e)) => {
                let name = e.name();
                match name.local_name().as_ref() {
                    b"response" => {
                        current_href = None;
                        is_collection = false;
                        content_length = None;
                        in_propstat = false;
                        in_prop = false;
                        in_content_length = false;
                        status_is_200 = false;
                        saw_status = false;
                        prop_has_collection = false;
                        prop_content_length = None;
                    }
                    b"propstat" => {
                        in_propstat = true;
                        prop_has_collection = false;
                        prop_content_length = None;
                        status_is_200 = false;
                        saw_status = false;
                    }
                    b"prop" => {
                        if in_propstat {
                            in_prop = true;
                        }
                    }
                    b"collection" => {
                        if in_prop {
                            prop_has_collection = true;
                        }
                    }
                    b"getcontentlength" => {
                        if in_prop {
                            in_content_length = true;
                        }
                    }
                    b"href" => {
                        in_href = true;
                    }
                    b"status" if in_propstat => {
                        in_status = true;
                    }
                    _ => {}
                }
            }
            Ok(Event::Text(ref e)) => {
                if let Ok(text) = e.unescape() {
                    if in_href {
                        current_href = Some(text.to_string());
                    } else if in_content_length {
                        if let Ok(parsed) = text.trim().parse::<u64>() {
                            prop_content_length = Some(parsed);
                        }
                    } else if in_status {
                        saw_status = true;
                        status_is_200 = propfind_status_is_success(&text);
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                let name = e.name();
                match name.local_name().as_ref() {
                    b"getcontentlength" => {
                        in_content_length = false;
                    }
                    b"prop" => {
                        in_prop = false;
                        in_content_length = false;
                    }
                    b"propstat" => {
                        let propstat_ok = status_is_200 || !saw_status;
                        if propstat_ok {
                            if prop_has_collection {
                                is_collection = true;
                            }
                            if prop_content_length.is_some() {
                                content_length = prop_content_length;
                            }
                        }
                        in_propstat = false;
                        in_prop = false;
                        in_content_length = false;
                        prop_has_collection = false;
                        prop_content_length = None;
                        saw_status = false;
                        status_is_200 = false;
                    }
                    b"response" => {
                        if let Some(ref href) = current_href {
                            let href_path = extract_url_path(href);

                            // 跳过自身目录
                            if href_path == base_path {
                                continue;
                            }

                            let name = href_path
                                .rsplit_once('/')
                                .map(|(_, n)| n)
                                .unwrap_or(&href_path)
                                .to_string();

                            if name.is_empty() {
                                continue;
                            }

                            let rel_path =
                                if let Some(stripped) = href_path.strip_prefix(&base_path) {
                                    let rest = stripped.trim_start_matches('/');
                                    if rest.is_empty() {
                                        name.clone()
                                    } else {
                                        rest.to_string()
                                    }
                                } else {
                                    name.clone()
                                };

                            let is_dir = is_collection || href.ends_with('/');

                            entries.push(DirEntry {
                                name,
                                path: rel_path,
                                is_dir,
                                size: if is_dir { None } else { content_length },
                            });
                        }
                    }
                    b"href" => {
                        in_href = false;
                    }
                    b"status" => {
                        in_status = false;
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => {
                return Err(WebDAVError(format!("XML 解析错误: {}", e)));
            }
            _ => {}
        }
        buf.clear();
    }

    entries.sort_by(|a, b| {
        b.is_dir
            .cmp(&a.is_dir)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(entries)
}

fn extract_url_path(raw: &str) -> String {
    let path = if let Ok(parsed) = reqwest::Url::parse(raw) {
        parsed.path().to_string()
    } else {
        raw.split('?').next().unwrap_or(raw).to_string()
    };
    let unescaped = urlencoding::decode(&path).unwrap_or(std::borrow::Cow::Borrowed(&path));
    unescaped.trim_end_matches('/').to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_propfind_extracts_directories_and_files() {
        let xml = r#"<?xml version="1.0" encoding="utf-8"?>
<D:multistatus xmlns:D="DAV:">
  <D:response>
    <D:href>/dav/</D:href>
    <D:propstat>
      <D:prop>
        <D:resourcetype><D:collection/></D:resourcetype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/dav/photos/</D:href>
    <D:propstat>
      <D:prop>
        <D:resourcetype><D:collection/></D:resourcetype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/dav/ipa%20files/</D:href>
    <D:propstat>
      <D:prop>
        <D:resourcetype><D:collection/></D:resourcetype>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
  <D:response>
    <D:href>/dav/app.ipa</D:href>
    <D:propstat>
      <D:prop>
        <D:resourcetype/>
        <D:getcontentlength>123456</D:getcontentlength>
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
</D:multistatus>"#;

        let entries = parse_propfind_response(xml, "https://example.com/dav/").unwrap();
        // Self (/dav/) should be skipped
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0].size, None);
        assert_eq!(entries[2].size, Some(123456));

        // Directories first, sorted
        assert!(entries[0].is_dir);
        assert_eq!(entries[0].name, "ipa files");
        assert_eq!(entries[0].path, "ipa files");

        assert!(entries[1].is_dir);
        assert_eq!(entries[1].name, "photos");
        assert_eq!(entries[1].path, "photos");

        assert!(!entries[2].is_dir);
        assert_eq!(entries[2].name, "app.ipa");
        assert_eq!(entries[2].path, "app.ipa");
    }

    #[test]
    fn managed_remote_names_keep_clean_canonical_format() {
        let execution = uuid::Uuid::new_v4().to_string();
        let root = Path::new("downloads/artifacts")
            .join("a".repeat(64))
            .join(&execution);
        assert_eq!(
            remote_filename(&root.join("iSH-1.3.2@app.ish.iSH.ipa")).unwrap(),
            "iSH-1.3.2@app.ish.iSH.ipa"
        );
        assert_eq!(
            remote_filename(&root.join("香色闺阁-2.56.1@com.appbox.StandarReader.ipa")).unwrap(),
            "香色闺阁-2.56.1@com.appbox.StandarReader.ipa"
        );
        let long_name = format!("{}-1.0.0@com.example.app.ipa", "应用".repeat(60));
        let truncated = remote_filename(&root.join(long_name)).unwrap();
        assert!(truncated.len() <= 255);
        assert!(truncated.ends_with("@com.example.app.ipa"));
        assert!(remote_filename(&root.join(format!("App@{}.ipa", "b".repeat(252)))).is_err());
    }

    #[test]
    fn external_and_legacy_paths_keep_original_remote_names() {
        let execution = uuid::Uuid::new_v4().to_string();
        let hash = "a".repeat(64);
        for path in [
            "downloads/App@bundle.ipa".to_string(),
            format!(
                "downloads/artifacts/not-a-hash/{}/App@bundle.ipa",
                execution
            ),
            format!("downloads/artifacts/{}/not-a-uuid/App@bundle.ipa", hash),
            format!("downloads/other/{}/{}/App@bundle.ipa", hash, execution),
            format!(
                "downloads/artifacts/{}/{}/extra/App@bundle.ipa",
                hash, execution
            ),
            format!(
                "downloads/../artifacts/{}/{}/App@bundle.ipa",
                hash, execution
            ),
        ] {
            assert_eq!(
                remote_filename(Path::new(&path)).unwrap(),
                "App@bundle.ipa",
                "{}",
                path
            );
        }
    }

    #[tokio::test]
    async fn upload_fast_skips_when_remote_head_exists_with_matching_size() {
        use std::sync::{
            atomic::{AtomicUsize, Ordering},
            Arc,
        };
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let content = b"same-version-ipa-payload".to_vec();
        let root = std::env::temp_dir().join(format!("webdav-skip-head-{}", uuid::Uuid::new_v4()));
        let path = root
            .join("artifacts")
            .join("a".repeat(64))
            .join(uuid::Uuid::new_v4().to_string())
            .join("iSH-1.3.2@app.ish.iSH.ipa");
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, &content).unwrap();

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let put_count = Arc::new(AtomicUsize::new(0));
        let put_count_srv = Arc::clone(&put_count);
        let expected_len = content.len();
        let server = tokio::spawn(async move {
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = [0u8; 4096];
            let read = socket.read(&mut buf).await.unwrap();
            let req = String::from_utf8_lossy(&buf[..read]);
            let first_line = req.lines().next().unwrap_or("");
            if first_line.starts_with("PUT ") {
                put_count_srv.fetch_add(1, Ordering::SeqCst);
            }
            assert_eq!(first_line, "HEAD /iSH-1.3.2@app.ish.iSH.ipa HTTP/1.1");
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                expected_len
            );
            socket.write_all(resp.as_bytes()).await.unwrap();
        });

        let target = WebDAVTarget {
            url: format!("http://{}", address),
            username: String::new(),
            password: String::new(),
            remote_path: "/".to_string(),
        };
        let outcome = tokio::time::timeout(Duration::from_secs(10), upload_file(&target, &path))
            .await
            .unwrap()
            .unwrap();
        server.await.unwrap();
        std::fs::remove_dir_all(root).unwrap();

        assert!(outcome.skipped);
        assert_eq!(
            outcome.remote_url,
            format!("http://{}/iSH-1.3.2@app.ish.iSH.ipa", address)
        );
        assert_eq!(put_count.load(Ordering::SeqCst), 0);
    }

    #[test]
    fn parse_propfind_single_file_rejects_empty_malformed_and_error_only_responses() {
        assert_eq!(parse_propfind_single_file("").unwrap(), None);
        assert!(parse_propfind_single_file("<d:multistatus><broken").is_err());
        assert!(parse_propfind_single_file("<d:multistatus></wrong>").is_err());

        let not_found_xml = r#"<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/dav/test.ipa</d:href>
    <d:propstat>
      <d:prop><d:getcontentlength/></d:prop>
      <d:status>HTTP/1.1 404 Not Found</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>"#;
        assert_eq!(parse_propfind_single_file(not_found_xml).unwrap(), None);

        let mixed_ok_xml = r#"<?xml version="1.0" encoding="utf-8"?>
<d:multistatus xmlns:d="DAV:">
  <d:response>
    <d:href>/dav/test.ipa</d:href>
    <d:propstat>
      <d:prop><d:getcontentlength>4096</d:getcontentlength><d:resourcetype/></d:prop>
      <d:status>HTTP/1.1 200 OK</d:status>
    </d:propstat>
    <d:propstat>
      <d:prop><d:displayname/></d:prop>
      <d:status>HTTP/1.1 404 Not Found</d:status>
    </d:propstat>
  </d:response>
</d:multistatus>"#;
        assert_eq!(
            parse_propfind_single_file(mixed_ok_xml).unwrap(),
            Some((false, Some(4096)))
        );
    }

    #[tokio::test]
    async fn upload_fast_skips_via_propfind_when_head_not_allowed() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let content = b"propfind-existing-payload".to_vec();
        let path =
            std::env::temp_dir().join(format!("webdav-skip-propfind-{}.ipa", uuid::Uuid::new_v4()));
        std::fs::write(&path, &content).unwrap();
        let expected_len = content.len();

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let mut methods = Vec::new();
            for _ in 0..2 {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut buf = [0u8; 4096];
                let read = socket.read(&mut buf).await.unwrap();
                let req = String::from_utf8_lossy(&buf[..read]);
                let first_line = req.lines().next().unwrap_or("").to_string();
                let method = first_line
                    .split_whitespace()
                    .next()
                    .unwrap_or("")
                    .to_string();
                methods.push(method.clone());
                if method == "HEAD" {
                    socket
                        .write_all(
                            b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                        )
                        .await
                        .unwrap();
                } else {
                    let xml = format!(
                        r#"<?xml version="1.0" encoding="utf-8"?><d:multistatus xmlns:d="DAV:"><d:response><d:propstat><d:prop><d:getcontentlength>{}</d:getcontentlength><d:resourcetype/></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>"#,
                        expected_len
                    );
                    let resp = format!(
                        "HTTP/1.1 207 Multi-Status\r\nContent-Type: application/xml\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                        xml.len(),
                        xml
                    );
                    socket.write_all(resp.as_bytes()).await.unwrap();
                }
            }
            methods
        });

        let target = WebDAVTarget {
            url: format!("http://{}", address),
            username: String::new(),
            password: String::new(),
            remote_path: "/".to_string(),
        };
        let outcome = upload_file(&target, &path).await.unwrap();
        let methods = server.await.unwrap();
        let _ = std::fs::remove_file(&path);

        assert!(outcome.skipped);
        assert_eq!(methods, vec!["HEAD", "PROPFIND"]);
    }

    #[tokio::test]
    async fn upload_overwrites_truncated_remote_file() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let content = vec![7u8; 200_000];
        let path =
            std::env::temp_dir().join(format!("webdav-overwrite-{}.ipa", uuid::Uuid::new_v4()));
        std::fs::write(&path, &content).unwrap();

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            // 1. HEAD returns truncated size (1000 bytes vs 200_000)
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut buf = [0u8; 4096];
            let _ = socket.read(&mut buf).await.unwrap();
            socket
                .write_all(b"HTTP/1.1 200 OK\r\nContent-Length: 1000\r\nConnection: close\r\n\r\n")
                .await
                .unwrap();
            drop(socket);

            // 2. PUT uploads full file
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut received = Vec::new();
            let mut buffer = [0u8; 64 * 1024];
            let header_end = loop {
                let read = socket.read(&mut buffer).await.unwrap();
                assert!(read > 0);
                received.extend_from_slice(&buffer[..read]);
                if let Some(pos) = received.windows(4).position(|w| w == b"\r\n\r\n") {
                    break pos + 4;
                }
            };
            let headers = String::from_utf8_lossy(&received[..header_end]).to_lowercase();
            assert!(headers.starts_with("put "));
            let length = headers
                .lines()
                .find_map(|line| line.strip_prefix("content-length:"))
                .map(|v| v.trim().parse::<usize>().unwrap())
                .unwrap();
            while received.len() < header_end + length {
                let read = socket.read(&mut buffer).await.unwrap();
                assert!(read > 0);
                received.extend_from_slice(&buffer[..read]);
            }
            socket
                .write_all(
                    b"HTTP/1.1 201 Created\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                )
                .await
                .unwrap();
            received[header_end..].len()
        });

        let target = WebDAVTarget {
            url: format!("http://{}", address),
            username: String::new(),
            password: String::new(),
            remote_path: "/".to_string(),
        };
        let outcome = upload_file(&target, &path).await.unwrap();
        let uploaded_len = server.await.unwrap();
        let _ = std::fs::remove_file(&path);

        assert!(!outcome.skipped);
        assert_eq!(uploaded_len, content.len());
    }

    #[tokio::test]
    async fn upload_streams_file_with_content_length() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let content = (0..300_000u32).map(|i| (i % 251) as u8).collect::<Vec<_>>();
        let path = std::env::temp_dir().join(format!("webdav-upload-{}.ipa", std::process::id()));
        std::fs::write(&path, &content).unwrap();

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            // 1. HEAD probe -> 404 Not Found
            let (mut probe_socket, _) = listener.accept().await.unwrap();
            let mut probe_buf = [0u8; 4096];
            let _ = probe_socket.read(&mut probe_buf).await.unwrap();
            probe_socket
                .write_all(
                    b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                )
                .await
                .unwrap();
            drop(probe_socket);

            // 2. PUT upload
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut received = Vec::new();
            let mut buffer = [0u8; 64 * 1024];
            let header_end = loop {
                let read = socket.read(&mut buffer).await.unwrap();
                assert!(read > 0, "connection closed before headers");
                received.extend_from_slice(&buffer[..read]);
                if let Some(pos) = received.windows(4).position(|w| w == b"\r\n\r\n") {
                    break pos + 4;
                }
            };
            let headers = String::from_utf8_lossy(&received[..header_end]).to_lowercase();
            let length = headers
                .lines()
                .find_map(|line| line.strip_prefix("content-length:"))
                .map(|value| value.trim().parse::<usize>().unwrap())
                .expect("Content-Length header");
            while received.len() < header_end + length {
                let read = socket.read(&mut buffer).await.unwrap();
                assert!(read > 0, "connection closed before body");
                received.extend_from_slice(&buffer[..read]);
            }
            socket
                .write_all(
                    b"HTTP/1.1 201 Created\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                )
                .await
                .unwrap();
            (headers, received[header_end..].to_vec())
        });

        let target = WebDAVTarget {
            url: format!("http://{}", address),
            username: String::new(),
            password: String::new(),
            remote_path: "/".to_string(),
        };
        let outcome = upload_file(&target, &path).await.unwrap();
        let (headers, body) = server.await.unwrap();
        let _ = std::fs::remove_file(&path);

        assert!(!outcome.skipped);
        assert_eq!(
            outcome.remote_url,
            target.file_url(path.file_name().unwrap().to_str().unwrap())
        );
        assert!(headers.starts_with("put "));
        assert!(!headers.contains("transfer-encoding: chunked"));
        assert_eq!(body, content);
    }

    #[test]
    fn url_builder_encodes_unicode_and_special_path_segments() {
        let target = WebDAVTarget {
            url: "http://192.168.2.12:5244/dav/".to_string(),
            username: String::new(),
            password: String::new(),
            remote_path: "/Hubu/Save/IOS/商店app备份/dir #1".to_string(),
        };
        assert_eq!(
            target.dir_url(),
            "http://192.168.2.12:5244/dav/Hubu/Save/IOS/%E5%95%86%E5%BA%97app%E5%A4%87%E4%BB%BD/dir%20%231"
        );
        assert_eq!(
            target.file_url("iSH-1.3.2@app.ish.iSH.ipa"),
            "http://192.168.2.12:5244/dav/Hubu/Save/IOS/%E5%95%86%E5%BA%97app%E5%A4%87%E4%BB%BD/dir%20%231/iSH-1.3.2@app.ish.iSH.ipa"
        );
        assert_eq!(
            sanitize_url_for_display("https://user:secret@dav.example.com/ipa/app.ipa"),
            "https://dav.example.com/ipa/app.ipa"
        );
    }

    #[tokio::test]
    async fn upload_reports_monotonic_progress() {
        use std::sync::{Arc, Mutex};
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let content = vec![42u8; UPLOAD_READ_CHUNK + 4096];
        let path =
            std::env::temp_dir().join(format!("webdav-upload-progress-{}.ipa", std::process::id()));
        std::fs::write(&path, &content).unwrap();

        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            // 1. HEAD probe -> 404 Not Found
            let (mut probe_socket, _) = listener.accept().await.unwrap();
            let mut probe_buf = [0u8; 4096];
            let _ = probe_socket.read(&mut probe_buf).await.unwrap();
            probe_socket
                .write_all(
                    b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                )
                .await
                .unwrap();
            drop(probe_socket);

            // 2. PUT upload
            let (mut socket, _) = listener.accept().await.unwrap();
            let mut received = Vec::new();
            let mut buffer = [0u8; 64 * 1024];
            let header_end = loop {
                let read = socket.read(&mut buffer).await.unwrap();
                received.extend_from_slice(&buffer[..read]);
                if let Some(pos) = received.windows(4).position(|w| w == b"\r\n\r\n") {
                    break pos + 4;
                }
            };
            let headers = String::from_utf8_lossy(&received[..header_end]).to_lowercase();
            let length = headers
                .lines()
                .find_map(|line| line.strip_prefix("content-length:"))
                .map(|value| value.trim().parse::<usize>().unwrap())
                .unwrap();
            while received.len() < header_end + length {
                let read = socket.read(&mut buffer).await.unwrap();
                received.extend_from_slice(&buffer[..read]);
            }
            socket
                .write_all(
                    b"HTTP/1.1 201 Created\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                )
                .await
                .unwrap();
        });

        let events = Arc::new(Mutex::new(Vec::<(u64, u64)>::new()));
        let events_cb = Arc::clone(&events);
        let target = WebDAVTarget {
            url: format!("http://{}", address),
            username: String::new(),
            password: String::new(),
            remote_path: "/".to_string(),
        };
        let outcome = upload_file_with_progress(&target, &path, move |uploaded, total| {
            events_cb.lock().unwrap().push((uploaded, total));
        })
        .await
        .unwrap();
        server.await.unwrap();
        let _ = std::fs::remove_file(&path);

        assert!(!outcome.skipped);
        let recorded = events.lock().unwrap();
        assert_eq!(recorded.first().copied(), Some((0, content.len() as u64)));
        assert_eq!(
            recorded.last().copied(),
            Some((content.len() as u64, content.len() as u64))
        );
        assert!(recorded.len() >= 3);
        assert!(recorded.windows(2).all(|w| w[0].0 <= w[1].0));
    }
}
