import { resolve } from "path";
import { execSync } from "child_process";
import { defineConfig } from "electron-vite";
import UnoCSS from "unocss/vite";
import vue from "@vitejs/plugin-vue";
import AutoImport from "unplugin-auto-import/vite";
import Icons from "unplugin-icons/vite";
import IconsResolver from "unplugin-icons/resolver";
import { FileSystemIconLoader } from "unplugin-icons/loaders";
import RekaResolver from "reka-ui/resolver";
import Components from "unplugin-vue-components/vite";
import pkg from "./package.json" with { type: "json" };

/** 获取构建期 git 元数据 */
const getGitMetadata = (): { commit: string; date: string } => {
  try {
    const metadata = execSync("git log -1 --format=%H%x1f%cI").toString().trim().split("\x1f");
    return {
      commit: metadata[0]?.slice(0, 7) || "unknown",
      date: metadata[1] || "unknown",
    };
  } catch {
    return { commit: "unknown", date: "unknown" };
  }
};

const gitMetadata = getGitMetadata();

export default defineConfig({
  main: {
    publicDir: resolve(__dirname, "public"),
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "electron/main/index.ts"),
          "fingerprint.worker": resolve(
            __dirname,
            "electron/main/services/recognition/fingerprint.worker.ts",
          ),
        },
      },
    },
    resolve: {
      alias: {
        "@main": resolve(__dirname, "electron/main"),
        "@shared": resolve(__dirname, "shared"),
        "@splayer/audio-engine": resolve(__dirname, "native/audio-engine"),
        "@splayer/audio-capture": resolve(__dirname, "native/audio-capture"),
        "@splayer/media-ctrl": resolve(__dirname, "native/media-ctrl"),
        "@splayer/taskbar-lyric": resolve(__dirname, "native/taskbar-lyric"),
        "@splayer/taskbar-thumbnail": resolve(__dirname, "native/taskbar-thumbnail"),
        "@splayer/opencc": resolve(__dirname, "native/opencc"),
      },
    },
  },
  preload: {
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "electron/preload/index.ts"),
        },
      },
    },
  },
  renderer: {
    root: ".",
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
      __APP_REPO_URL__: JSON.stringify(pkg.repository.url),
      __APP_REPO_NAME__: JSON.stringify(pkg.productName),
      __APP_AUTHOR__: JSON.stringify(pkg.author.name),
      __APP_HOMEPAGE__: JSON.stringify(pkg.homepage),
      __APP_AUTHOR_URL__: JSON.stringify(pkg.author.url),
      __COMMIT_HASH__: JSON.stringify(gitMetadata.commit),
      __COMMIT_DATE__: JSON.stringify(gitMetadata.date),
    },
    server: {
      port: 14558,
      watch: {
        ignored: ["**/native/**/target/**"],
      },
    },
    publicDir: resolve(__dirname, "public"),
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, "index.html"),
          "desktop-lyric": resolve(__dirname, "windows/desktop-lyric/index.html"),
          "taskbar-lyric": resolve(__dirname, "windows/taskbar-lyric/index.html"),
        },
        output: {
          manualChunks(id): string | null {
            if (!id.includes("node_modules")) return null;
            if (id.includes("/marked/") || id.includes("\\marked\\")) return "markdown";
            if (id.includes("/localforage/") || id.includes("\\localforage\\")) return "storage";
            // reka-ui 仅被懒加载的 Folders 路由使用，不单独成 chunk，
            // 否则 manualChunks 会让它进入所有入口的 modulepreload，白增首屏下载
            return null;
          },
        },
      },
    },
    resolve: {
      alias: {
        "@": resolve("src"),
        "@shared": resolve(__dirname, "shared"),
        "@windows": resolve(__dirname, "windows"),
        "@root": resolve(__dirname),
      },
    },
    plugins: [
      vue(),
      UnoCSS(),
      AutoImport({
        imports: ["vue", "pinia", "vue-router", "@vueuse/core", "vue-i18n"],
        eslintrc: {
          enabled: true,
          filepath: "./auto-eslint.mjs",
        },
      }),
      Icons({
        compiler: "vue3",
        scale: 1,
        customCollections: {
          sp: FileSystemIconLoader("./src/assets/icons"),
        },
      }),
      Components({
        dirs: ["src/components"],
        resolvers: [RekaResolver(), IconsResolver({ prefix: "icon", customCollections: ["sp"] })],
      }),
    ],
  },
});
