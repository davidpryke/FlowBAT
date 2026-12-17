// Everything is bundled (no CDN), so FlowBAT works on air-gapped sensor networks.
import "bootstrap/dist/css/bootstrap.min.css";
import "@fontsource/lato/400.css";
import "@fontsource/lato/700.css";
import "@fortawesome/fontawesome-free/css/fontawesome.min.css";
import "@fortawesome/fontawesome-free/css/solid.min.css";
import "@fortawesome/fontawesome-free/css/regular.min.css";
import "tom-select/dist/css/tom-select.bootstrap5.min.css";
import "./styles/theme.css";

import { createPinia } from "pinia";
import { createApp } from "vue";
import App from "./App.vue";
import { i18n } from "./i18n/index.js";
import { createAppRouter } from "./router.js";

const app = createApp(App);
app.use(createPinia());
app.use(i18n);
app.use(createAppRouter());
app.mount("#app");
