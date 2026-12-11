/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "a9ed4b68083725df8546e8fa893d45bb"
  }, {
    "url": "pwa-512x512.png",
    "revision": "37669b54c0e38f6ab3a820c62217918c"
  }, {
    "url": "pwa-192x192.png",
    "revision": "ab928229013ed3bdbc695d510f558ff6"
  }, {
    "url": "index.html",
    "revision": "58e358d3346f702454864e352c7b59ce"
  }, {
    "url": "icon.svg",
    "revision": "4d2de5b1b08d2fa9a386e51c86601b6f"
  }, {
    "url": "icon.ico",
    "revision": "8e80cf934b2335b18f1b8fdc587099e0"
  }, {
    "url": "favicon.ico",
    "revision": "a8f8b20e34963485fe259f04638a8432"
  }, {
    "url": "download-win7.html",
    "revision": "1266468c0bcca8a30ba29059a7c8fb8b"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "72eec52d1337fa275e8ca8cf00799746"
  }, {
    "url": "PathoLab_Pro_Win7_Offline.html",
    "revision": "c3b53618816de85674811aef051ef4e7"
  }, {
    "url": "PathoLab_Pro_Offline.html",
    "revision": "c3b53618816de85674811aef051ef4e7"
  }, {
    "url": "win7-package/PathoLab_Pro_App.html",
    "revision": "c3b53618816de85674811aef051ef4e7"
  }, {
    "url": "win7/index.html",
    "revision": "1266468c0bcca8a30ba29059a7c8fb8b"
  }, {
    "url": "download-win7/index.html",
    "revision": "1266468c0bcca8a30ba29059a7c8fb8b"
  }, {
    "url": "assets/index-BOIZ6NMU.js",
    "revision": null
  }, {
    "url": "assets/index-B6iyvP6J.css",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "72eec52d1337fa275e8ca8cf00799746"
  }, {
    "url": "favicon.ico",
    "revision": "a8f8b20e34963485fe259f04638a8432"
  }, {
    "url": "icon.ico",
    "revision": "8e80cf934b2335b18f1b8fdc587099e0"
  }, {
    "url": "icon.svg",
    "revision": "4d2de5b1b08d2fa9a386e51c86601b6f"
  }, {
    "url": "pwa-192x192.png",
    "revision": "ab928229013ed3bdbc695d510f558ff6"
  }, {
    "url": "pwa-512x512.png",
    "revision": "37669b54c0e38f6ab3a820c62217918c"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "a9ed4b68083725df8546e8fa893d45bb"
  }, {
    "url": "manifest.webmanifest",
    "revision": "b888eaecabcaa65efbfe69601dca4ee3"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/PathoLab_Pro_/, /^\/PathoLabPro\.exe/, /^\/START_PATHOLAB_PRO\.bat/, /^\/SETUP_PATHOLAB_PRO\.bat/, /^\/download/, /^\/win7/, /^\/api\//]
  }));

}));
