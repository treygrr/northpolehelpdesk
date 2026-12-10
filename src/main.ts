import { createApp } from "vue";
import App from "./App.vue";
import { connect } from "./lib/store";
import { router } from "./router";
import "./style.css";

createApp(App).use(router).mount("#app");
connect();
