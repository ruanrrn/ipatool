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
/// Base timeout for uploads; `upload_timeout` adds time proportional to the file size.
const UPLOAD_BASE_TIMEOUT: Duration = Duration::from_secs(300);
/// Slowest sustained upload rate tolerated before an upload is considered stalled.
const UPLOAD_MIN_BYTES_PER_SEC: u64 = 128 * 1024;
const UPLOAD_READ_CHUNK: usize = 256 * 1024;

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
    fn file_url(&self, filename: &str) -> String {
        self.build_url(Some(filename))
    }

    fn dir_url(&self) -> String {
        self.build_url(None)
    }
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

/// Keep legacy/manual uploads unchanged. Only completed managed artifacts have the exact
/// artifacts/<lowercase SHA256>/<canonical v4 UUID>/<name>.ipa layout.
fn remote_filename(local_path: &Path) -> Result<String, WebDAVError> {
    let filename = local_path
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(|| WebDAVError("无法解析文件名".to_string()))?;
    let managed_execution = (|| {
        let execution_dir = local_path.parent()?;
        let execution = execution_dir.file_name()?.to_str()?;
        let id = uuid::Uuid::parse_str(execution).ok()?;
        if id.to_string() != execution || id.get_version_num() != 4 {
            return None;
        }
        let account_dir = execution_dir.parent()?;
        let account = account_dir.file_name()?.to_str()?;
        if account.len() != 64
            || !account
                .bytes()
                .all(|byte| byte.is_ascii_digit() || (b'a'..=b'f').contains(&byte))
            || account_dir.parent()?.file_name()? != "artifacts"
            || local_path
                .components()
                .any(|part| matches!(part, std::path::Component::ParentDir))
            || !filename.ends_with(".ipa")
        {
            return None;
        }
        Some(execution)
    })();
    let Some(execution) = managed_execution else {
        return Ok(filename.to_string());
    };

    // A UUID keeps both accounts and repeated executions distinct without adding remote
    // directories. Preserve the OTA @bundle.ipa suffix and truncate only the display name.
    let (display, suffix) = filename
        .rsplit_once('@')
        .map(|(display, _)| (display, &filename[display.len()..]))
        .unwrap_or((&filename[..filename.len() - 4], ".ipa"));
    let budget = 255usize
        .checked_sub(execution.len() + 1 + suffix.len())
        .ok_or_else(|| {
            WebDAVError("IPA bundle 后缀过长，无法生成唯一的 WebDAV 文件名".to_string())
        })?;
    let mut end = display.len().min(budget);
    while !display.is_char_boundary(end) {
        end -= 1;
    }
    Ok(format!("{}-{}{}", &display[..end], execution, suffix))
}

/// 上传本地文件到 WebDAV。
/// 自动创建目标目录（MKCOL），然后 PUT 文件。
/// 返回上传后的完整 URL（不含凭据）。
pub async fn upload_file(target: &WebDAVTarget, local_path: &Path) -> Result<String, WebDAVError> {
    upload_file_with_progress(target, local_path, |_, _| {}).await
}

/// 上传本地文件到 WebDAV，并按分块流式上报 `(uploaded_bytes, total_bytes)` 进度。
pub async fn upload_file_with_progress<F>(
    target: &WebDAVTarget,
    local_path: &Path,
    on_progress: F,
) -> Result<String, WebDAVError>
where
    F: Fn(u64, u64) + Send + Sync + 'static,
{
    let filename = remote_filename(local_path)?;

    // 1. 确保目标目录存在（MKCOL，已存在不报错）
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

    // 2. 以流的方式读取文件：多 GB 的 IPA 不应整体读入内存。
    let file = fs::File::open(local_path)
        .await
        .map_err(|e| WebDAVError(format!("无法读取本地文件: {}", e)))?;
    let metadata = file
        .metadata()
        .await
        .map_err(|e| WebDAVError(format!("无法获取文件信息: {}", e)))?;
    let file_size = metadata.len();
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

    // 3. PUT 上传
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
        return Ok(display_url);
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
}

/// 列出 WebDAV 目录内容。
/// 对目标 URL 发 PROPFIND Depth:1，解析返回的 XML 提取 href 和资源类型。
/// 过滤掉自身（href == dir_url 或 href == dir_url/），只返回子条目。
pub async fn list_directory(target: &WebDAVTarget) -> Result<Vec<DirEntry>, WebDAVError> {
    let dir_url = target.dir_url();

    let resp = target
        .request(
            reqwest::Method::from_bytes(b"PROPFIND").unwrap(),
            &dir_url,
        )
        .header("Depth", "1")
        .header("Content-Type", "application/xml; charset=utf-8")
        .body(
            r#"<?xml version="1.0" encoding="utf-8"?><propfind xmlns="DAV:"><prop><resourcetype/></prop></propfind>"#,
        )
        .send()
        .await
        .map_err(|e| WebDAVError(format!("PROPFIND 请求失败: {}", e)))?;

    let status = resp.status().as_u16();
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
    let mut in_propstat = false;
    let mut in_prop = false;
    let mut in_href = false;
    let mut in_status = false;
    let mut status_is_200 = false;
    let mut prop_has_collection = false;
    let mut buf = Vec::new();

    loop {
        match reader.read_event_into(&mut buf) {
            Ok(Event::Start(ref e)) | Ok(Event::Empty(ref e)) => {
                let name = e.name();
                match name.local_name().as_ref() {
                    b"response" => {
                        current_href = None;
                        is_collection = false;
                        in_propstat = false;
                        in_prop = false;
                        status_is_200 = false;
                        prop_has_collection = false;
                    }
                    b"propstat" => {
                        in_propstat = true;
                        prop_has_collection = false;
                        status_is_200 = false;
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
                    } else if in_status {
                        status_is_200 = text.contains("200 OK") || text.contains("200");
                    }
                }
            }
            Ok(Event::End(ref e)) => {
                let name = e.name();
                match name.local_name().as_ref() {
                    b"propstat" => {
                        if prop_has_collection && (status_is_200 || !in_status) {
                            is_collection = true;
                        }
                        in_propstat = false;
                        in_prop = false;
                        prop_has_collection = false;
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
      </D:prop>
      <D:status>HTTP/1.1 200 OK</D:status>
    </D:propstat>
  </D:response>
</D:multistatus>"#;

        let entries = parse_propfind_response(xml, "https://example.com/dav/").unwrap();
        // Self (/dav/) should be skipped
        assert_eq!(entries.len(), 3);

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
    fn managed_remote_names_preserve_suffix_and_bound_utf8_bytes() {
        let execution = uuid::Uuid::new_v4().to_string();
        let root = Path::new("downloads/artifacts")
            .join("a".repeat(64))
            .join(&execution);
        let filename = format!("{}@com.example.app.ipa", "应用".repeat(60));
        let name = remote_filename(&root.join(filename)).unwrap();
        assert!(name.len() <= 255);
        assert!(name.ends_with(&format!("-{}@com.example.app.ipa", execution)));
        assert_eq!(
            remote_filename(&root.join("App.ipa")).unwrap(),
            format!("App-{}.ipa", execution)
        );
        assert!(remote_filename(&root.join(format!("App@{}.ipa", "b".repeat(240)))).is_err());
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
    async fn managed_uploads_keep_accounts_and_executions_distinct() {
        use tokio::io::{AsyncReadExt, AsyncWriteExt};

        let root = std::env::temp_dir().join(format!("webdav-isolation-{}", uuid::Uuid::new_v4()));
        let mut files = Vec::new();
        for (account, body) in [
            ('a', b"account-a-first".as_slice()),
            ('b', b"account-b".as_slice()),
            ('a', b"account-a-again".as_slice()),
        ] {
            let path = root
                .join("artifacts")
                .join(account.to_string().repeat(64))
                .join(uuid::Uuid::new_v4().to_string())
                .join("App-1@com.example.app.ipa");
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, body).unwrap();
            files.push((path, body.to_vec()));
        }
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
        let address = listener.local_addr().unwrap();
        let server = tokio::spawn(async move {
            let mut uploads = Vec::new();
            for _ in 0..3 {
                let (mut socket, _) = listener.accept().await.unwrap();
                let mut received = Vec::new();
                let mut buffer = [0u8; 4096];
                let header_end = loop {
                    let read = socket.read(&mut buffer).await.unwrap();
                    assert!(read > 0);
                    received.extend_from_slice(&buffer[..read]);
                    if let Some(pos) = received.windows(4).position(|part| part == b"\r\n\r\n") {
                        break pos + 4;
                    }
                };
                let headers = String::from_utf8_lossy(&received[..header_end]);
                let request = headers.lines().next().unwrap().to_string();
                assert!(
                    request.starts_with("PUT "),
                    "unexpected request: {}",
                    request
                );
                let length = headers
                    .lines()
                    .find_map(|line| {
                        let (key, value) = line.split_once(':')?;
                        key.eq_ignore_ascii_case("content-length")
                            .then(|| value.trim().parse::<usize>().unwrap())
                    })
                    .unwrap();
                while received.len() < header_end + length {
                    let read = socket.read(&mut buffer).await.unwrap();
                    assert!(read > 0);
                    received.extend_from_slice(&buffer[..read]);
                }
                uploads.push((request, received[header_end..header_end + length].to_vec()));
                socket
                    .write_all(
                        b"HTTP/1.1 201 Created\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
                    )
                    .await
                    .unwrap();
            }
            uploads
        });
        let target = WebDAVTarget {
            url: format!("http://{}", address),
            username: String::new(),
            password: String::new(),
            remote_path: "/".to_string(),
        };
        let mut urls = std::collections::HashSet::new();
        for (path, _) in &files {
            let url = tokio::time::timeout(Duration::from_secs(10), upload_file(&target, path))
                .await
                .unwrap()
                .unwrap();
            assert!(url.ends_with("@com.example.app.ipa"));
            assert!(urls.insert(url));
        }
        let uploads = tokio::time::timeout(Duration::from_secs(10), server)
            .await
            .unwrap()
            .unwrap();
        let mut requests = std::collections::HashSet::new();
        for ((request, body), (path, expected)) in uploads.into_iter().zip(&files) {
            let expected_path = format!("/{}", remote_filename(path).unwrap());
            assert_eq!(request, format!("PUT {} HTTP/1.1", expected_path));
            assert!(requests.insert(request));
            assert_eq!(&body, expected);
        }
        std::fs::remove_dir_all(root).unwrap();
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
        let remote_url = upload_file(&target, &path).await.unwrap();
        let (headers, body) = server.await.unwrap();
        let _ = std::fs::remove_file(&path);

        assert_eq!(
            remote_url,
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
        upload_file_with_progress(&target, &path, move |uploaded, total| {
            events_cb.lock().unwrap().push((uploaded, total));
        })
        .await
        .unwrap();
        server.await.unwrap();
        let _ = std::fs::remove_file(&path);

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
