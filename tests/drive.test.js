import test from "node:test";
import assert from "node:assert/strict";
import { GoogleDriveStore } from "../src/drive.js";

test("Google token request does not force the consent screen", async () => {
  const previousGoogle = globalThis.google;
  let tokenClientConfig;
  let requestArguments;
  globalThis.google = {
    accounts: {
      oauth2: {
        initTokenClient(config) {
          tokenClientConfig = config;
          return {
            requestAccessToken(...args) {
              requestArguments = args;
              config.callback({ access_token: "test-token", expires_in: 3600 });
            }
          };
        }
      }
    }
  };

  try {
    const store = new GoogleDriveStore();
    await store.connect("test.apps.googleusercontent.com");

    assert.deepEqual(requestArguments, []);
    assert.equal(tokenClientConfig.client_id, "test.apps.googleusercontent.com");
    assert.equal(store.hasValidToken(), true);
  } finally {
    if (previousGoogle === undefined) {
      delete globalThis.google;
    } else {
      globalThis.google = previousGoogle;
    }
  }
});

test("findOrCreateFile reuses the saved Drive file ID", async () => {
  const store = new GoogleDriveStore();
  const requestedUrls = [];
  store.request = async url => {
    requestedUrls.push(url);
    return { id: "saved-file-id", name: "RozliczTo.json", trashed: false };
  };

  assert.equal(await store.findOrCreateFile("saved-file-id"), "saved-file-id");
  assert.equal(requestedUrls.length, 1);
  assert.match(requestedUrls[0], /\/files\/saved-file-id\?/);
});
