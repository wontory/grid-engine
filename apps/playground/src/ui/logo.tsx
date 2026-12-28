import { css } from "../../styled-system/css/index.js";

const logo = css({ alignSelf: "center", flexShrink: 0, width: "[20px]", height: "[20px]" });

/** The logo mark, coloured by the app theme. Keep in sync with public/logo.svg (favicon, README). */
export function Logo() {
  return (
    <svg className={logo} viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M4 2h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM4 22h16a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z"
        fill="currentColor"
      />
      <rect x="10" y="12" width="20" height="8" rx="2" fill="#10a870" />
    </svg>
  );
}
