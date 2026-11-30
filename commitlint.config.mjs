export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "scope-enum": [
      2,
      "always",
      [
        "core",
        "table",
        "table-v8",
        "virtual",
        "react",
        "playground",
        "bench",
        "docs",
        "repo",
        "deps",
      ],
    ],
  },
};
