export class GoogleDriveStore {
  constructor() {
    this.tokenClient = null;
    this.accessToken = null;
    this.tokenExpiresAt = 0;
    this.clientId = null;
    this.identityServicesPromise = null;
  }

  loadIdentityServices() {
    if (globalThis.google?.accounts?.oauth2) return Promise.resolve();
    if (!this.identityServicesPromise) {
      this.identityServicesPromise = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.onload = resolve;
        script.onerror = () => {
          this.identityServicesPromise = null;
          reject(new Error("Nie udało się pobrać biblioteki Google Identity."));
        };
        document.head.append(script);
      });
    }
    return this.identityServicesPromise;
  }

  async connect(clientId) {
    await this.loadIdentityServices();
    if (!clientId?.includes(".apps.googleusercontent.com")) {
      throw new Error("Podaj poprawny OAuth Client ID.");
    }
    this.clientId = clientId;
    return new Promise((resolve, reject) => {
      this.tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: "https://www.googleapis.com/auth/drive.file",
        callback: response => {
          if (response.error) {
            this.accessToken = null;
            this.tokenExpiresAt = 0;
            return reject(new Error(response.error));
          }
          this.accessToken = response.access_token;
          this.tokenExpiresAt = Date.now() + Number(response.expires_in || 3600) * 1000;
          resolve(response);
        },
        error_callback: error => reject(new Error(
          error?.message || error?.type || "Nie udało się połączyć z kontem Google."
        ))
      });
      this.tokenClient.requestAccessToken();
    });
  }

  hasValidToken(clientId = this.clientId) {
    return Boolean(
      this.accessToken
      && this.clientId === clientId
      && this.tokenExpiresAt > Date.now() + 30_000
    );
  }

  async findOrCreateFile(preferredFileId) {
    if (preferredFileId) {
      try {
        const file = await this.request(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(preferredFileId)}?fields=id,name,trashed`
        );
        if (file.name === "RozliczTo.json" && !file.trashed) return file.id;
      } catch (error) {
        if (error.status !== 404) throw error;
      }
    }

    const query = "name='RozliczTo.json' and trashed=false";
    const search = await this.request(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime)&spaces=drive&orderBy=modifiedTime%20desc`
    );
    if (search.files?.length) return search.files[0].id;

    const create = await this.request("https://www.googleapis.com/drive/v3/files", {
      method: "POST",
      body: JSON.stringify({ name: "RozliczTo.json", mimeType: "application/json" })
    });
    await this.writeFile(create.id, {
      version: 1,
      operations: [],
      standingOrders: [],
      deletedRecords: [],
      updatedAt: new Date().toISOString()
    });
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
      if (response.status === 401) {
        this.accessToken = null;
        this.tokenExpiresAt = 0;
      }
      const error = new Error(`Google Drive: ${response.status} ${message}`);
      error.status = response.status;
      throw error;
    }
    return returnText ? response.text() : response.json();
  }
}
