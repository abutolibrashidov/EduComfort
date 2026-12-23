import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import "antd/dist/reset.css";
import "./index.css";
import "./styles/dashboard.css";
import "./styles/responsive.css"; // last: screen-size safety rules for every panel
import "./i18n"; // Initialize i18n
import { initAnalytics } from "./analytics";
import { initPwa } from "./pwa";

initAnalytics();
initPwa();

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </React.StrictMode>
);
