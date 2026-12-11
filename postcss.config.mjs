// PostCSS 設定：Tailwind CSS 編譯 + 自動加瀏覽器前綴
/** @type {import('postcss-load-config').Config} */
const config = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};

export default config;
