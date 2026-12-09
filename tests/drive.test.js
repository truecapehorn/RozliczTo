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
