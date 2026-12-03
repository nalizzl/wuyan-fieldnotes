async function readResponse(response) {
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "此收件链接暂不可用。");
    return data;
}
export async function getPublicDropInfo(token) {
    return readResponse(await fetch("/api/drop/" + encodeURIComponent(token), {cache:"no-store"}));
}
export async function uploadViaDrop(token, file, sender) {
    const headers = {"Content-Type":"application/octet-stream", "X-File-Name":encodeURIComponent(file.name)};
    if (sender.trim()) headers["X-Sender-Name"] = encodeURIComponent(sender.trim());
    return readResponse(await fetch("/api/drop/" + encodeURIComponent(token) + "/upload", {method:"POST", headers, body:file}));
}
