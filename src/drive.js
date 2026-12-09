export class GoogleDriveStore {
  constructor() {
    this.tokenClient = null;
    this.accessToken = null;
  }

  loadIdentityServices() {
    return new Promise((resolve, reject) => {
      if (globalThis.google?.accounts?.oauth2) return resolve();
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Nie udało się pobrać biblioteki Google Identity."));
      document.head.append(script);
    });
  }

  async connect(clientId) {
    await this.loadIdentityServices();
    if (!clientId?.includes(".apps.googleusercontent.com")) {
      throw new Error("Podaj poprawny OAuth Client ID.");
    }
    return new Promise((resolve, reject) => {
      this.tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: response => {
          if (response.error) return reject(new Error(response.error));
          this.accessToken = response.access_token;
          resolve(response);
        },
        error_callback: reject
      });
      this.tokenClient.requestAccessToken({ prompt: "consent" });
    });
  }

  async findOrCreateFile() {
    const query = "name='RozliczTo.json' and trashed=false";
    const search = await this.request(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime)&spaces=drive`
    );
    if (search.files?.length) return search.files[0].id;

    const create = await this.request("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      body: JSON.stringify({ name: "RozliczTo.json", mimeType: "application/json" })
    });
    await this.writeFile(create.id, { version: 1, operations: [], standingOrders: [], updatedAt: new Date().toISOString() });
    return create.id;
  }

  async readFile(fileId) {
    const response = await this.request(`https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`, {}, true);
    return response;
  }

  async writeFile(fileId, data) {
    await this.request(
      `https://www.googleapis.com/upload/drive/v3/files/${fileId}?uploadType=media`,
      { method: "PATCH", body: JSON.stringify(data) }
    );
  }

  async request(url, options = {}, returnText = false) {
    if (!this.accessToken) throw new Error("Najpierw połącz aplikację z Google.");
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", `Bearer ${this.accessToken}`);
    if (options.body) headers.set("Content-Type", "application/json");

    const response = await fetch(url, { ...options, headers });
    if (!response.ok) {
      const message = await response.text();
      throw new Error(`Google Drive: ${response.status} ${message}`);
    }
    return returnText ? response.text() : response.json();
  }
}
