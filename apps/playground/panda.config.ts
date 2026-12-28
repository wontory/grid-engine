import { defineConfig } from "@pandacss/dev";

// Only the tokens the playground uses. Light values are the base; `_dark` applies under
// [data-theme=dark] (see ThemeProvider).
export default defineConfig({
  presets: ["@pandacss/preset-base"],
  preflight: true,
  include: ["./src/**/*.{ts,tsx}"],
  exclude: [],
  outdir: "styled-system",
  outExtension: "js",
  forceImportExtension: true,
  jsxFramework: "react",
  strictTokens: true,
  strictPropertyValues: true,
  conditions: {
    extend: {
      dark: "[data-theme=dark] &",
    },
  },
  globalCss: {
    ":root": {
      "--fonts-sans":
        '"Noto Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif',
    },
  },
  theme: {
    extend: {
      tokens: {
        fontWeights: {
          medium: {
            value: "500",
          },
        },
        lineHeights: {
          "4-5": {
            value: "1.125rem",
          },
        },
      },
      semanticTokens: {
        colors: {
          transparent: {
            value: "oklch(0 0 0 / 0)",
          },
          bg: {
            canvas: {
              default: {
                value: {
                  base: "oklch(1 0 0)",
                  _dark: "oklch(0.227 0.065 258)",
                },
              },
            },
            neutral: {
              subtle: {
                value: {
                  base: "oklch(0.985 0.002 258)",
                  _dark: "oklch(0.31 0.055 258)",
                },
              },
              muted: {
                value: {
                  base: "oklch(0.966 0.003 258)",
                  _dark: "oklch(0.404 0.046 258)",
                },
              },
            },
            raised: {
              default: {
                value: {
                  base: "oklch(1 0 0)",
                  _dark: "oklch(0.357 0.05 258)",
                },
              },
            },
            overlay: {
              default: {
                value: {
                  base: "oklch(1 0 0)",
                  _dark: "oklch(0.404 0.046 258)",
                },
              },
            },
            transparent: {
              default: {
                value: "oklch(0 0 0 / 0)",
              },
            },
            primary: {
              default: {
                value: {
                  base: "oklch(0.499 0.197 260)",
                  _dark: "oklch(0.757 0.105 260)",
                },
              },
              subtle: {
                value: {
                  base: "oklch(0.971 0.0136 260)",
                  _dark: "oklch(0.331 0.1 260)",
                },
              },
            },
            secondary: {
              default: {
                value: {
                  base: "oklch(0.948 0.005 258)",
                  _dark: "oklch(0.31 0.055 258)",
                },
              },
              hover: {
                value: {
                  base: "oklch(0.917 0.01 258)",
                  _dark: "oklch(0.404 0.046 258)",
                },
              },
            },
            info: {
              default: {
                value: {
                  base: "oklch(0.473 0.074 205)",
                  _dark: "oklch(0.757 0.109 205)",
                },
              },
              subtle: {
                value: {
                  base: "oklch(0.97 0.018 205)",
                  _dark: "oklch(0.331 0.042 205)",
                },
              },
            },
          },
          fg: {
            neutral: {
              default: {
                value: {
                  base: "oklch(0.31 0.055 258)",
                  _dark: "oklch(0.966 0.003 258)",
                },
              },
              muted: {
                value: {
                  base: "oklch(0.404 0.046 258)",
                  _dark: "oklch(0.917 0.01 258)",
                },
              },
              subtle: {
                value: {
                  base: "oklch(0.54 0.043 258)",
                  _dark: "oklch(0.877 0.014 258)",
                },
              },
              disabled: {
                value: {
                  base: "oklch(0.757 0.029 258)",
                  _dark: "oklch(0.619 0.04 258)",
                },
              },
            },
            onPrimary: {
              default: {
                value: {
                  base: "oklch(1 0 0)",
                  _dark: "oklch(0.17 0.05 258)",
                },
              },
            },
            primary: {
              default: {
                value: {
                  base: "oklch(0.499 0.197 260)",
                  _dark: "oklch(0.838 0.072 260)",
                },
              },
            },
            onSecondary: {
              default: {
                value: {
                  base: "oklch(0.31 0.055 258)",
                  _dark: "oklch(0.966 0.003 258)",
                },
              },
            },
          },
          border: {
            neutral: {
              default: {
                value: {
                  base: "oklch(0.877 0.014 258)",
                  _dark: "oklch(0.54 0.043 258)",
                },
              },
              muted: {
                value: {
                  base: "oklch(0.917 0.01 258)",
                  _dark: "oklch(0.31 0.055 258)",
                },
              },
              subtle: {
                value: {
                  base: "oklch(0.917 0.01 258)",
                  _dark: "oklch(0.54 0.043 258)",
                },
              },
              strong: {
                value: {
                  base: "oklch(0.619 0.04 258)",
                  _dark: "oklch(0.757 0.029 258)",
                },
              },
            },
            focus: {
              default: {
                value: {
                  base: "oklch(0.499 0.197 260)",
                  _dark: "oklch(0.686 0.146 260)",
                },
              },
            },
          },
        },
        spacing: {
          "0": {
            value: "0rem",
          },
          padding: {
            control: {
              value: "0.5rem",
            },
            surface: {
              value: "1rem",
            },
            overlay: {
              value: "0.75rem",
            },
            compact: {
              value: "0.25rem",
            },
            none: {
              value: "0rem",
            },
          },
          gap: {
            related: {
              value: "0.5rem",
            },
            distinct: {
              value: "1rem",
            },
            inline: {
              value: "0.375rem",
            },
          },
        },
        sizes: {
          "0": {
            value: "0rem",
          },
          full: {
            value: "100%",
          },
          control: {
            xs: {
              value: "1.5rem",
            },
            sm: {
              value: "1.75rem",
            },
          },
          icon: {
            xs: {
              value: "0.75rem",
            },
            sm: {
              value: "1rem",
            },
          },
          surface: {
            overlayMin: {
              value: "12rem",
            },
            overlayMax: {
              value: "20rem",
            },
          },
          fill: {
            value: "100%",
          },
        },
        radii: {
          full: {
            value: "9999px",
          },
          control: {
            value: "0.25rem",
          },
          surface: {
            value: "0.5rem",
          },
          overlay: {
            value: "0.25rem",
          },
          inset: {
            value: "0.125rem",
          },
          pill: {
            value: "9999px",
          },
        },
        borderWidths: {
          "0": {
            value: "0px",
          },
          divider: {
            value: "1px",
          },
          emphasis: {
            value: "2px",
          },
          focus: {
            value: "2px",
          },
        },
        shadows: {
          raised: {
            value:
              "0px 1.6px 3.6px 0px oklch(0.31 0.055 258 / 0.11), 0px 0.3px 0.9px 0px oklch(0.31 0.055 258 / 0.07)",
          },
          overlay: {
            value:
              "0px 3.2px 7.2px 0px oklch(0.31 0.055 258 / 0.13), 0px 0.6px 1.8px 0px oklch(0.31 0.055 258 / 0.11)",
          },
        },
        durations: {
          fast: {
            value: "100ms",
          },
          interaction: {
            value: {
              base: "100ms",
              _motionReduce: "0ms",
            },
          },
          reveal: {
            value: {
              base: "200ms",
              _motionReduce: "0ms",
            },
          },
        },
        easings: {
          interaction: {
            value: {
              base: "cubic-bezier(0.2, 0, 0, 1)",
              _motionReduce: "cubic-bezier(0, 0, 1, 1)",
            },
          },
          enter: {
            value: {
              base: "cubic-bezier(0, 0, 0, 1)",
              _motionReduce: "cubic-bezier(0, 0, 1, 1)",
            },
          },
          exit: {
            value: {
              base: "cubic-bezier(0.3, 0, 1, 1)",
              _motionReduce: "cubic-bezier(0, 0, 1, 1)",
            },
          },
        },
      },
      textStyles: {
        title: {
          s: {
            value: {
              fontFamily: "var(--fonts-sans)",
              fontSize: "1rem",
              fontWeight: "500",
              lineHeight: "1.25rem",
              letterSpacing: "0em",
            },
          },
          xs: {
            value: {
              fontFamily: "var(--fonts-sans)",
              fontSize: "0.875rem",
              fontWeight: "500",
              lineHeight: "{lineHeights.4-5}",
              letterSpacing: "0em",
            },
          },
        },
        body: {
          m: {
            value: {
              fontFamily: "var(--fonts-sans)",
              fontSize: "0.875rem",
              fontWeight: "400",
              lineHeight: "1.25rem",
              letterSpacing: "0em",
            },
          },
          s: {
            value: {
              fontFamily: "var(--fonts-sans)",
              fontSize: "0.75rem",
              fontWeight: "400",
              lineHeight: "{lineHeights.4-5}",
              letterSpacing: "0em",
            },
          },
        },
        label: {
          s: {
            value: {
              fontFamily: "var(--fonts-sans)",
              fontSize: "0.75rem",
              fontWeight: "400",
              lineHeight: "{lineHeights.4-5}",
              letterSpacing: "0em",
            },
          },
        },
        detail: {
          value: {
            fontFamily: "var(--fonts-sans)",
            fontSize: "0.75rem",
            fontWeight: "400",
            lineHeight: "{lineHeights.4-5}",
            letterSpacing: "0em",
          },
        },
      },
      layerStyles: {
        reveal: {
          value: {
            opacity: 1,
            transform: "scale(1)",
            transformOrigin: "var(--transform-origin, center)",
            transitionProperty: "opacity, transform, display",
            transitionDuration: "reveal",
            transitionTimingFunction: "enter",
            transitionBehavior: "allow-discrete",
            _starting: {
              opacity: 0,
              transform: "scale(0.97)",
            },
            _closed: {
              opacity: 0,
              transform: "scale(0.97)",
              transitionDuration: "interaction",
              transitionTimingFunction: "exit",
            },
          },
        },
      },
    },
  },
});
