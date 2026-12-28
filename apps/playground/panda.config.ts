import { defineConfig } from '@pandacss/dev';

// Design tokens with a light and a dark theme. The base preset brings the conditions and utilities
// the component styles in src/shared/ui are written in.
const tokens = {
  conditions: {
    extend: {
      motionReduce: '@media (prefers-reduced-motion: reduce)',
      motionSafe: '@media (prefers-reduced-motion: no-preference)',
      readOnly: '&:is([readonly], [data-readonly], [aria-readonly=true])',
    },
  },
  theme: {
    extend: {
      tokens: {
        borderWidths: {
          '0': {
            value: '0px',
          },
          '1': {
            value: '1px',
          },
          '2': {
            value: '2px',
          },
          '4': {
            value: '4px',
          },
        },
        colors: {
          neutral: {
            '0': {
              value: 'oklch(1 0 0)',
            },
            '50': {
              value: 'oklch(0.985 0.002 258)',
            },
            '100': {
              value: 'oklch(0.966 0.003 258)',
            },
            '200': {
              value: 'oklch(0.948 0.005 258)',
            },
            '300': {
              value: 'oklch(0.917 0.01 258)',
            },
            '400': {
              value: 'oklch(0.877 0.014 258)',
            },
            '500': {
              value: 'oklch(0.757 0.029 258)',
            },
            '600': {
              value: 'oklch(0.619 0.04 258)',
            },
            '650': {
              value: 'oklch(0.54 0.043 258)',
            },
            '700': {
              value: 'oklch(0.404 0.046 258)',
            },
            '750': {
              value: 'oklch(0.357 0.05 258)',
            },
            '800': {
              value: 'oklch(0.31 0.055 258)',
            },
            '900': {
              value: 'oklch(0.227 0.065 258)',
            },
            '950': {
              value: 'oklch(0.17 0.05 258)',
            },
            '1000': {
              value: 'oklch(0 0 0)',
            },
          },
          red: {
            '50': {
              value: 'oklch(0.97 0.014 25)',
            },
            '100': {
              value: 'oklch(0.899 0.046 25)',
            },
            '200': {
              value: 'oklch(0.828 0.078 25)',
            },
            '300': {
              value: 'oklch(0.757 0.122 25)',
            },
            '400': {
              value: 'oklch(0.686 0.179 25)',
            },
            '500': {
              value: 'oklch(0.615 0.215 25)',
            },
            '600': {
              value: 'oklch(0.544 0.209 25)',
            },
            '700': {
              value: 'oklch(0.473 0.176 25)',
            },
            '800': {
              value: 'oklch(0.402 0.139 25)',
            },
            '900': {
              value: 'oklch(0.331 0.099 25)',
            },
            '950': {
              value: 'oklch(0.26 0.063 25)',
            },
          },
          orange: {
            '50': {
              value: 'oklch(0.971 0.012 43.28)',
            },
            '100': {
              value: 'oklch(0.898 0.044 44.551)',
            },
            '200': {
              value: 'oklch(0.828 0.088 45.117)',
            },
            '300': {
              value: 'oklch(0.758 0.134 45.107)',
            },
            '400': {
              value: 'oklch(0.686 0.173 44.87)',
            },
            '500': {
              value: 'oklch(0.615 0.166 44.791)',
            },
            '600': {
              value: 'oklch(0.544 0.147 45.109)',
            },
            '700': {
              value: 'oklch(0.472 0.125 44.88)',
            },
            '800': {
              value: 'oklch(0.402 0.101 45.185)',
            },
            '900': {
              value: 'oklch(0.331 0.08 45.388)',
            },
            '950': {
              value: 'oklch(0.26 0.06 45.241)',
            },
          },
          amber: {
            '50': {
              value: 'oklch(0.97 0.018 70)',
            },
            '100': {
              value: 'oklch(0.899 0.046 70)',
            },
            '200': {
              value: 'oklch(0.828 0.088 70)',
            },
            '300': {
              value: 'oklch(0.757 0.135 70)',
            },
            '400': {
              value: 'oklch(0.686 0.131 70)',
            },
            '500': {
              value: 'oklch(0.615 0.123 70)',
            },
            '600': {
              value: 'oklch(0.544 0.112 70)',
            },
            '700': {
              value: 'oklch(0.473 0.094 70)',
            },
            '800': {
              value: 'oklch(0.402 0.074 70)',
            },
            '900': {
              value: 'oklch(0.331 0.053 70)',
            },
            '950': {
              value: 'oklch(0.26 0.034 70)',
            },
          },
          olive: {
            '50': {
              value: 'oklch(0.969 0.018 123.969)',
            },
            '100': {
              value: 'oklch(0.9 0.047 126.08)',
            },
            '200': {
              value: 'oklch(0.827 0.088 125.211)',
            },
            '300': {
              value: 'oklch(0.7577 0.1355 124.8466)',
            },
            '400': {
              value: 'oklch(0.687 0.1665 125.0359)',
            },
            '500': {
              value: 'oklch(0.615 0.15 125.046)',
            },
            '600': {
              value: 'oklch(0.543 0.1345 124.862)',
            },
            '700': {
              value: 'oklch(0.473 0.116 124.862)',
            },
            '800': {
              value: 'oklch(0.401 0.093 124.547)',
            },
            '900': {
              value: 'oklch(0.33 0.066 124.513)',
            },
            '950': {
              value: 'oklch(0.261 0.044 125.655)',
            },
          },
          green: {
            '50': {
              value: 'oklch(0.97 0.018 150)',
            },
            '100': {
              value: 'oklch(0.899 0.046 150)',
            },
            '200': {
              value: 'oklch(0.828 0.088 150)',
            },
            '300': {
              value: 'oklch(0.757 0.135 150)',
            },
            '400': {
              value: 'oklch(0.686 0.166 150)',
            },
            '500': {
              value: 'oklch(0.615 0.156 150)',
            },
            '600': {
              value: 'oklch(0.544 0.142 150)',
            },
            '700': {
              value: 'oklch(0.473 0.12 150)',
            },
            '800': {
              value: 'oklch(0.402 0.094 150)',
            },
            '900': {
              value: 'oklch(0.331 0.067 150)',
            },
            '950': {
              value: 'oklch(0.26 0.043 150)',
            },
          },
          cyan: {
            '50': {
              value: 'oklch(0.97 0.018 205)',
            },
            '100': {
              value: 'oklch(0.899 0.046 205)',
            },
            '200': {
              value: 'oklch(0.828 0.088 205)',
            },
            '300': {
              value: 'oklch(0.757 0.109 205)',
            },
            '400': {
              value: 'oklch(0.686 0.103 205)',
            },
            '500': {
              value: 'oklch(0.615 0.097 205)',
            },
            '600': {
              value: 'oklch(0.544 0.088 205)',
            },
            '700': {
              value: 'oklch(0.473 0.074 205)',
            },
            '800': {
              value: 'oklch(0.402 0.058 205)',
            },
            '900': {
              value: 'oklch(0.331 0.042 205)',
            },
            '950': {
              value: 'oklch(0.26 0.027 205)',
            },
          },
          sky: {
            '50': {
              value: 'oklch(0.97 0.014 231.203)',
            },
            '100': {
              value: 'oklch(0.899 0.044 230.234)',
            },
            '200': {
              value: 'oklch(0.828 0.08 230.221)',
            },
            '300': {
              value: 'oklch(0.756 0.113 230.241)',
            },
            '400': {
              value: 'oklch(0.687 0.126 229.925)',
            },
            '500': {
              value: 'oklch(0.6143 0.1125 230.3633)',
            },
            '600': {
              value: 'oklch(0.5448 0.0982 229.9045)',
            },
            '700': {
              value: 'oklch(0.473 0.086 230.491)',
            },
            '800': {
              value: 'oklch(0.402 0.073 230.15)',
            },
            '900': {
              value: 'oklch(0.331 0.0594 229.4213)',
            },
            '950': {
              value: 'oklch(0.261 0.045 230.489)',
            },
          },
          blue: {
            '50': {
              value: 'oklch(0.971 0.0136 260)',
            },
            '100': {
              value: 'oklch(0.937 0.029 260)',
            },
            '200': {
              value: 'oklch(0.838 0.072 260)',
            },
            '300': {
              value: 'oklch(0.757 0.105 260)',
            },
            '400': {
              value: 'oklch(0.686 0.146 260)',
            },
            '500': {
              value: 'oklch(0.615 0.192 260)',
            },
            '600': {
              value: 'oklch(0.499 0.197 260)',
            },
            '700': {
              value: 'oklch(0.447 0.1823 260)',
            },
            '800': {
              value: 'oklch(0.39 0.159 260)',
            },
            '900': {
              value: 'oklch(0.331 0.1 260)',
            },
            '950': {
              value: 'oklch(0.26 0.064 260)',
            },
          },
          violet: {
            '50': {
              value: 'oklch(0.969 0.015 294.472)',
            },
            '100': {
              value: 'oklch(0.898 0.045 295.194)',
            },
            '200': {
              value: 'oklch(0.828 0.086 294.987)',
            },
            '300': {
              value: 'oklch(0.758 0.13 294.723)',
            },
            '400': {
              value: 'oklch(0.687 0.17 294.804)',
            },
            '500': {
              value: 'oklch(0.615 0.193 295.028)',
            },
            '600': {
              value: 'oklch(0.543 0.205 294.949)',
            },
            '700': {
              value: 'oklch(0.473 0.192 295.292)',
            },
            '800': {
              value: 'oklch(0.403 0.17 295.131)',
            },
            '900': {
              value: 'oklch(0.33 0.145 294.949)',
            },
            '950': {
              value: 'oklch(0.259 0.115 294.738)',
            },
          },
          pink: {
            '50': {
              value: 'oklch(0.969 0.014 350.085)',
            },
            '100': {
              value: 'oklch(0.9 0.046 350.158)',
            },
            '200': {
              value: 'oklch(0.829 0.087 349.798)',
            },
            '300': {
              value: 'oklch(0.757 0.134 350.01)',
            },
            '400': {
              value: 'oklch(0.687 0.179 349.876)',
            },
            '500': {
              value: 'oklch(0.615 0.205 349.923)',
            },
            '600': {
              value: 'oklch(0.544 0.194 350.121)',
            },
            '700': {
              value: 'oklch(0.473 0.169 349.821)',
            },
            '800': {
              value: 'oklch(0.402 0.144 349.906)',
            },
            '900': {
              value: 'oklch(0.331 0.115 349.682)',
            },
            '950': {
              value: 'oklch(0.26 0.089 349.947)',
            },
          },
          transparent: {
            value: 'oklch(0 0 0 / 0)',
          },
        },
        durations: {
          instant: {
            value: '0ms',
          },
          fast: {
            value: '100ms',
          },
          normal: {
            value: '200ms',
          },
          slow: {
            value: '250ms',
          },
          slower: {
            value: '400ms',
          },
        },
        easings: {
          linear: {
            value: 'cubic-bezier(0, 0, 1, 1)',
          },
          standard: {
            value: 'cubic-bezier(0.2, 0, 0, 1)',
          },
          accelerate: {
            value: 'cubic-bezier(0.3, 0, 1, 1)',
          },
          decelerate: {
            value: 'cubic-bezier(0, 0, 0, 1)',
          },
          emphasized: {
            value: 'cubic-bezier(0.05, 0.7, 0.1, 1)',
          },
        },
        radii: {
          none: {
            value: '0rem',
          },
          xs: {
            value: '0.125rem',
          },
          sm: {
            value: '0.25rem',
          },
          md: {
            value: '0.375rem',
          },
          lg: {
            value: '0.5rem',
          },
          xl: {
            value: '0.75rem',
          },
          '2xl': {
            value: '1rem',
          },
          '3xl': {
            value: '1.5rem',
          },
          full: {
            value: '9999px',
          },
        },
        shadows: {
          none: {
            value: '0px 0px 0px 0px oklch(0 0 0 / 0)',
          },
          xs: {
            value:
              '0px 0.8px 1.8px 0px oklch(0.31 0.055 258 / 0.13), 0px 0.15px 0.45px 0px oklch(0.31 0.055 258 / 0.11)',
          },
          sm: {
            value:
              '0px 1.6px 3.6px 0px oklch(0.31 0.055 258 / 0.11), 0px 0.3px 0.9px 0px oklch(0.31 0.055 258 / 0.07)',
          },
          md: {
            value:
              '0px 3.2px 7.2px 0px oklch(0.31 0.055 258 / 0.13), 0px 0.6px 1.8px 0px oklch(0.31 0.055 258 / 0.11)',
          },
          lg: {
            value:
              '0px 6.4px 14.4px 0px oklch(0.31 0.055 258 / 0.13), 0px 1.2px 3.6px 0px oklch(0.31 0.055 258 / 0.11)',
          },
          xl: {
            value:
              '0px 12.8px 28.8px 0px oklch(0.31 0.055 258 / 0.22), 0px 2.4px 7.4px 0px oklch(0.31 0.055 258 / 0.18)',
          },
        },
        sizes: {
          '0': {
            value: '0rem',
          },
          '1': {
            value: '0.25rem',
          },
          '3': {
            value: '0.75rem',
          },
          '4': {
            value: '1rem',
          },
          '5': {
            value: '1.25rem',
          },
          '6': {
            value: '1.5rem',
          },
          '7': {
            value: '1.75rem',
          },
          '8': {
            value: '2rem',
          },
          '9': {
            value: '2.25rem',
          },
          '10': {
            value: '2.5rem',
          },
          '11': {
            value: '2.75rem',
          },
          '12': {
            value: '3rem',
          },
          '16': {
            value: '4rem',
          },
          '20': {
            value: '5rem',
          },
          '24': {
            value: '6rem',
          },
          '32': {
            value: '8rem',
          },
          '48': {
            value: '12rem',
          },
          '64': {
            value: '16rem',
          },
          '80': {
            value: '20rem',
          },
          '96': {
            value: '24rem',
          },
          '120': {
            value: '30rem',
          },
          full: {
            value: '100%',
          },
        },
        spacing: {
          '0': {
            value: '0rem',
          },
          '1': {
            value: '0.25rem',
          },
          '2': {
            value: '0.5rem',
          },
          '3': {
            value: '0.75rem',
          },
          '4': {
            value: '1rem',
          },
          '5': {
            value: '1.25rem',
          },
          '6': {
            value: '1.5rem',
          },
          '8': {
            value: '2rem',
          },
          '10': {
            value: '2.5rem',
          },
          '12': {
            value: '3rem',
          },
          '16': {
            value: '4rem',
          },
          '20': {
            value: '5rem',
          },
          '24': {
            value: '6rem',
          },
          px: {
            value: '1px',
          },
          '1-5': {
            value: '0.375rem',
          },
        },
        fonts: {
          sans: {
            en: {
              value:
                '"Noto Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif',
            },
            ko: {
              value:
                '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
            },
            'zh-hans': {
              value: '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
            },
            'zh-hant': {
              value: '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif',
            },
            ja: {
              value: '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", Meiryo, system-ui, sans-serif',
            },
          },
          mono: {
            value: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
          },
        },
        fontSizes: {
          xs: {
            value: '0.75rem',
          },
          sm: {
            value: '0.875rem',
          },
          md: {
            value: '1rem',
          },
          lg: {
            value: '1.125rem',
          },
          xl: {
            value: '1.25rem',
          },
          '2xl': {
            value: '1.5rem',
          },
          '3xl': {
            value: '1.875rem',
          },
          '4xl': {
            value: '2.25rem',
          },
        },
        fontWeights: {
          regular: {
            value: '400',
          },
          medium: {
            value: '500',
          },
          semibold: {
            value: '600',
          },
          bold: {
            value: '700',
          },
        },
        lineHeights: {
          '4': {
            value: '1rem',
          },
          '5': {
            value: '1.25rem',
          },
          '6': {
            value: '1.5rem',
          },
          '7': {
            value: '1.75rem',
          },
          '4-5': {
            value: '1.125rem',
          },
          '5-5': {
            value: '1.375rem',
          },
          '6-5': {
            value: '1.625rem',
          },
          '7-5': {
            value: '1.875rem',
          },
        },
        letterSpacings: {
          tighter: {
            value: '-0.05em',
          },
          tight: {
            value: '-0.025em',
          },
          normal: {
            value: '0em',
          },
          wide: {
            value: '0.025em',
          },
          wider: {
            value: '0.05em',
          },
        },
      },
      semanticTokens: {
        borderWidths: {
          divider: {
            value: '{borderWidths.1}',
          },
          emphasis: {
            value: '{borderWidths.2}',
          },
          focus: {
            value: '{borderWidths.2}',
          },
          none: {
            value: '{borderWidths.0}',
          },
        },
        colors: {
          bg: {
            canvas: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            neutral: {
              subtle: {
                value: '{colors.neutral.50}',
              },
              muted: {
                value: '{colors.neutral.100}',
              },
            },
            inverse: {
              default: {
                value: '{colors.neutral.900}',
              },
            },
            raised: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            overlay: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            sunken: {
              default: {
                value: '{colors.neutral.100}',
              },
            },
            transparent: {
              default: {
                value: '{colors.transparent}',
              },
            },
            primary: {
              default: {
                value: '{colors.blue.600}',
              },
              hover: {
                value: '{colors.blue.700}',
              },
              active: {
                value: '{colors.blue.800}',
              },
              disabled: {
                value: '{colors.blue.200}',
              },
              subtle: {
                value: '{colors.blue.50}',
              },
            },
            secondary: {
              default: {
                value: '{colors.neutral.200}',
              },
              hover: {
                value: '{colors.neutral.300}',
              },
              active: {
                value: '{colors.neutral.400}',
              },
              disabled: {
                value: '{colors.neutral.50}',
              },
            },
            success: {
              default: {
                value: '{colors.green.700}',
              },
              hover: {
                value: '{colors.green.800}',
              },
              active: {
                value: '{colors.green.900}',
              },
              subtle: {
                value: '{colors.green.50}',
              },
            },
            info: {
              default: {
                value: '{colors.cyan.700}',
              },
              hover: {
                value: '{colors.cyan.800}',
              },
              active: {
                value: '{colors.cyan.900}',
              },
              subtle: {
                value: '{colors.cyan.50}',
              },
            },
            warning: {
              default: {
                value: '{colors.amber.700}',
              },
              hover: {
                value: '{colors.amber.800}',
              },
              active: {
                value: '{colors.amber.900}',
              },
              subtle: {
                value: '{colors.amber.50}',
              },
            },
            error: {
              default: {
                value: '{colors.red.600}',
              },
              hover: {
                value: '{colors.red.700}',
              },
              active: {
                value: '{colors.red.800}',
              },
              subtle: {
                value: '{colors.red.50}',
              },
            },
            selection: {
              default: {
                value: '{colors.blue.100}',
              },
            },
            accentRed: {
              default: {
                value: '{colors.red.600}',
              },
              subtle: {
                value: '{colors.red.50}',
              },
            },
            accentOrange: {
              default: {
                value: '{colors.orange.700}',
              },
              subtle: {
                value: '{colors.orange.50}',
              },
            },
            accentAmber: {
              default: {
                value: '{colors.amber.700}',
              },
              subtle: {
                value: '{colors.amber.50}',
              },
            },
            accentOlive: {
              default: {
                value: '{colors.olive.700}',
              },
              subtle: {
                value: '{colors.olive.50}',
              },
            },
            accentGreen: {
              default: {
                value: '{colors.green.700}',
              },
              subtle: {
                value: '{colors.green.50}',
              },
            },
            accentCyan: {
              default: {
                value: '{colors.cyan.700}',
              },
              subtle: {
                value: '{colors.cyan.50}',
              },
            },
            accentSky: {
              default: {
                value: '{colors.sky.700}',
              },
              subtle: {
                value: '{colors.sky.50}',
              },
            },
            accentBlue: {
              default: {
                value: '{colors.blue.700}',
              },
              subtle: {
                value: '{colors.blue.50}',
              },
            },
            accentViolet: {
              default: {
                value: '{colors.violet.700}',
              },
              subtle: {
                value: '{colors.violet.50}',
              },
            },
            accentPink: {
              default: {
                value: '{colors.pink.700}',
              },
              subtle: {
                value: '{colors.pink.50}',
              },
            },
          },
          fg: {
            neutral: {
              default: {
                value: '{colors.neutral.800}',
              },
              muted: {
                value: '{colors.neutral.700}',
              },
              subtle: {
                value: '{colors.neutral.650}',
              },
              disabled: {
                value: '{colors.neutral.500}',
              },
            },
            onEmphasis: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            onPrimary: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            primary: {
              default: {
                value: '{colors.blue.600}',
              },
            },
            onSecondary: {
              default: {
                value: '{colors.neutral.800}',
              },
            },
            onSuccess: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            success: {
              inverse: {
                value: '{colors.green.400}',
              },
              default: {
                value: '{colors.green.700}',
              },
            },
            onInfo: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            info: {
              inverse: {
                value: '{colors.cyan.400}',
              },
              default: {
                value: '{colors.cyan.700}',
              },
            },
            onWarning: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            warning: {
              inverse: {
                value: '{colors.amber.400}',
              },
              default: {
                value: '{colors.amber.700}',
              },
            },
            onError: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            error: {
              inverse: {
                value: '{colors.red.400}',
              },
              default: {
                value: '{colors.red.600}',
              },
            },
            accentAmber: {
              default: {
                value: '{colors.amber.700}',
              },
              muted: {
                value: '{colors.amber.500}',
              },
            },
            selection: {
              default: {
                value: '{colors.blue.900}',
              },
            },
            accentRed: {
              default: {
                value: '{colors.red.600}',
              },
              muted: {
                value: '{colors.red.500}',
              },
            },
            accentOrange: {
              default: {
                value: '{colors.orange.700}',
              },
              muted: {
                value: '{colors.orange.500}',
              },
            },
            accentOlive: {
              default: {
                value: '{colors.olive.700}',
              },
              muted: {
                value: '{colors.olive.500}',
              },
            },
            accentGreen: {
              default: {
                value: '{colors.green.700}',
              },
              muted: {
                value: '{colors.green.500}',
              },
            },
            accentCyan: {
              default: {
                value: '{colors.cyan.700}',
              },
              muted: {
                value: '{colors.cyan.500}',
              },
            },
            accentSky: {
              default: {
                value: '{colors.sky.700}',
              },
              muted: {
                value: '{colors.sky.500}',
              },
            },
            accentBlue: {
              default: {
                value: '{colors.blue.700}',
              },
              muted: {
                value: '{colors.blue.500}',
              },
            },
            accentViolet: {
              default: {
                value: '{colors.violet.700}',
              },
              muted: {
                value: '{colors.violet.500}',
              },
            },
            accentPink: {
              default: {
                value: '{colors.pink.700}',
              },
              muted: {
                value: '{colors.pink.500}',
              },
            },
          },
          border: {
            neutral: {
              default: {
                value: '{colors.neutral.400}',
              },
              muted: {
                value: '{colors.neutral.300}',
              },
              subtle: {
                value: '{colors.neutral.300}',
              },
              strong: {
                value: '{colors.neutral.600}',
              },
            },
            focus: {
              default: {
                value: '{colors.blue.600}',
              },
              muted: {
                value: '{colors.blue.400}',
              },
            },
            success: {
              default: {
                value: '{colors.green.100}',
              },
            },
            info: {
              default: {
                value: '{colors.cyan.100}',
              },
            },
            warning: {
              default: {
                value: '{colors.amber.100}',
              },
            },
            error: {
              default: {
                value: '{colors.red.100}',
              },
            },
          },
          system: {
            canvas: {
              value: 'Canvas',
            },
            canvasText: {
              value: 'CanvasText',
            },
            highlight: {
              value: 'Highlight',
            },
            highlightText: {
              value: 'HighlightText',
            },
            buttonFace: {
              value: 'ButtonFace',
            },
            buttonText: {
              value: 'ButtonText',
            },
            buttonBorder: {
              value: 'ButtonBorder',
            },
            grayText: {
              value: 'GrayText',
            },
            linkText: {
              value: 'LinkText',
            },
          },
        },
        shadows: {
          flat: {
            value: '{shadows.none}',
          },
          raised: {
            value: '{shadows.sm}',
          },
          overlay: {
            value: '{shadows.md}',
          },
          modal: {
            value: '{shadows.xl}',
          },
          notification: {
            value: '{shadows.lg}',
          },
        },
        durations: {
          interaction: {
            value: {
              base: '{durations.fast}',
              _motionReduce: '{durations.instant}',
            },
          },
          reveal: {
            value: {
              base: '{durations.normal}',
              _motionReduce: '{durations.instant}',
            },
          },
          expand: {
            value: {
              base: '{durations.slow}',
              _motionReduce: '{durations.instant}',
            },
          },
        },
        easings: {
          interaction: {
            value: {
              base: '{easings.standard}',
              _motionReduce: '{easings.linear}',
            },
          },
          enter: {
            value: {
              base: '{easings.decelerate}',
              _motionReduce: '{easings.linear}',
            },
          },
          exit: {
            value: {
              base: '{easings.accelerate}',
              _motionReduce: '{easings.linear}',
            },
          },
          continuous: {
            value: {
              base: '{easings.linear}',
              _motionReduce: '{easings.linear}',
            },
          },
        },
        radii: {
          control: {
            value: '{radii.sm}',
          },
          surface: {
            value: '{radii.lg}',
          },
          overlay: {
            value: '{radii.sm}',
          },
          panel: {
            value: '{radii.lg}',
          },
          inset: {
            value: '{radii.xs}',
          },
          pill: {
            value: '{radii.full}',
          },
          sharp: {
            value: '{radii.none}',
          },
        },
        sizes: {
          target: {
            minimum: {
              value: '{sizes.6}',
            },
            comfortable: {
              value: '{sizes.11}',
            },
          },
          control: {
            xs: {
              value: '{sizes.6}',
            },
            sm: {
              value: '{sizes.7}',
            },
            md: {
              value: '{sizes.8}',
            },
            lg: {
              value: '{sizes.10}',
            },
            xl: {
              value: '{sizes.12}',
            },
          },
          icon: {
            xs: {
              value: '{sizes.3}',
            },
            sm: {
              value: '{sizes.4}',
            },
            md: {
              value: '{sizes.5}',
            },
            lg: {
              value: '{sizes.6}',
            },
            xl: {
              value: '{sizes.8}',
            },
          },
          surface: {
            overlayMin: {
              value: '{sizes.48}',
            },
            overlayMax: {
              value: '{sizes.80}',
            },
            modal: {
              value: '{sizes.120}',
            },
          },
          none: {
            value: '{sizes.0}',
          },
          fill: {
            value: '{sizes.full}',
          },
          notification: {
            toastMax: {
              value: '{sizes.96}',
            },
            snackbarMin: {
              value: '{sizes.64}',
            },
            snackbarMax: {
              value: '{sizes.80}',
            },
            statusBar: {
              value: '{sizes.1}',
            },
          },
        },
        spacing: {
          padding: {
            control: {
              value: '{spacing.2}',
            },
            surface: {
              value: '{spacing.4}',
            },
            overlay: {
              value: '{spacing.3}',
            },
            compact: {
              value: '{spacing.1}',
            },
            none: {
              value: '{spacing.0}',
            },
            container: {
              value: '{spacing.6}',
            },
          },
          gap: {
            related: {
              value: '{spacing.2}',
            },
            distinct: {
              value: '{spacing.4}',
            },
            section: {
              value: '{spacing.8}',
            },
            inline: {
              value: '{spacing.1-5}',
            },
          },
          rhythm: {
            tight: {
              value: '{spacing.3}',
            },
            normal: {
              value: '{spacing.6}',
            },
            loose: {
              value: '{spacing.12}',
            },
          },
        },
      },
      textStyles: {
        title: {
          l: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.2xl}',
              fontWeight: '{fontWeights.medium}',
              lineHeight: '{lineHeights.7}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
          m: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.xl}',
              fontWeight: '{fontWeights.medium}',
              lineHeight: '{lineHeights.6}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
          s: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.md}',
              fontWeight: '{fontWeights.medium}',
              lineHeight: '{lineHeights.5}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
          xs: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.sm}',
              fontWeight: '{fontWeights.medium}',
              lineHeight: '{lineHeights.4-5}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
        },
        body: {
          m: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.sm}',
              fontWeight: '{fontWeights.regular}',
              lineHeight: '{lineHeights.5}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
          s: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.xs}',
              fontWeight: '{fontWeights.regular}',
              lineHeight: '{lineHeights.4-5}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
        },
        label: {
          m: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.sm}',
              fontWeight: '{fontWeights.regular}',
              lineHeight: '{lineHeights.5}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
          s: {
            value: {
              fontFamily: 'var(--fonts-sans)',
              fontSize: '{fontSizes.xs}',
              fontWeight: '{fontWeights.regular}',
              lineHeight: '{lineHeights.4-5}',
              letterSpacing: '{letterSpacings.normal}',
            },
          },
        },
        detail: {
          value: {
            fontFamily: 'var(--fonts-sans)',
            fontSize: '{fontSizes.xs}',
            fontWeight: '{fontWeights.regular}',
            lineHeight: '{lineHeights.4-5}',
            letterSpacing: '{letterSpacings.normal}',
          },
        },
        code: {
          value: {
            fontFamily: '{fonts.mono}',
            fontSize: '{fontSizes.sm}',
            fontWeight: '{fontWeights.regular}',
            lineHeight: '{lineHeights.4-5}',
            letterSpacing: '{letterSpacings.normal}',
          },
        },
      },
      layerStyles: {
        reveal: {
          value: {
            opacity: 1,
            transform: 'scale(1)',
            transformOrigin: 'var(--transform-origin, center)',
            transitionProperty: 'opacity, transform, display',
            transitionDuration: 'reveal',
            transitionTimingFunction: 'enter',
            transitionBehavior: 'allow-discrete',
            _starting: {
              opacity: 0,
              transform: 'scale(0.97)',
            },
            _closed: {
              opacity: 0,
              transform: 'scale(0.97)',
              transitionDuration: 'interaction',
              transitionTimingFunction: 'exit',
            },
          },
        },
        fade: {
          value: {
            opacity: 1,
            transitionProperty: 'opacity, display',
            transitionDuration: 'reveal',
            transitionTimingFunction: 'enter',
            transitionBehavior: 'allow-discrete',
            _starting: {
              opacity: 0,
            },
            _closed: {
              opacity: 0,
              transitionDuration: 'interaction',
              transitionTimingFunction: 'exit',
            },
          },
        },
        scrim: {
          value: {
            opacity: 0.5,
            transitionProperty: 'opacity, display',
            transitionDuration: 'reveal',
            transitionTimingFunction: 'enter',
            transitionBehavior: 'allow-discrete',
            _starting: {
              opacity: 0,
            },
            _closed: {
              opacity: 0,
              transitionDuration: 'interaction',
              transitionTimingFunction: 'exit',
            },
          },
        },
      },
      keyframes: {
        marqueeX: {
          from: {
            transform: 'translateX(0)',
            animationTimingFunction: 'linear',
          },
          to: {
            transform: 'translateX(var(--marquee-translate))',
          },
        },
        marqueeY: {
          from: {
            transform: 'translateY(0)',
            animationTimingFunction: 'linear',
          },
          to: {
            transform: 'translateY(var(--marquee-translate))',
          },
        },
        progressX: {
          from: {
            transform: 'translateX(var(--progress-from, 0))',
            animationTimingFunction: 'linear',
          },
          to: {
            transform: 'translateX(var(--progress-travel))',
          },
        },
        progressY: {
          from: {
            transform: 'translateY(var(--progress-from, 0))',
            animationTimingFunction: 'linear',
          },
          to: {
            transform: 'translateY(var(--progress-travel))',
          },
        },
        progressSpin: {
          from: {
            transform: 'rotate(-90deg)',
            animationTimingFunction: 'linear',
          },
          to: {
            transform: 'rotate(270deg)',
          },
        },
        pulse: {
          from: {
            opacity: '1',
          },
          to: {
            opacity: '0.4',
          },
        },
        expand: {
          from: {
            height: '0',
            paddingBlock: '0',
          },
          to: {
            height: 'var(--height)',
          },
        },
        collapse: {
          from: {
            height: 'var(--height)',
          },
          to: {
            height: '0',
            paddingBlock: '0',
          },
        },
      },
    },
  },
  globalCss: {
    ':root': {
      '--fonts-sans':
        '"Noto Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, system-ui, sans-serif',
      fontSynthesis: 'none',
    },
    ':lang(ko)': {
      '--fonts-sans':
        '"Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif',
      wordBreak: 'keep-all',
      overflowWrap: 'break-word',
    },
    ':lang(ja)': {
      '--fonts-sans': '"Noto Sans JP", "Hiragino Sans", "Yu Gothic", Meiryo, system-ui, sans-serif',
    },
    ':lang(zh-Hans), :lang(zh-CN), :lang(zh-SG)': {
      '--fonts-sans': '"Noto Sans SC", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif',
    },
    ':lang(zh-Hant), :lang(zh-TW), :lang(zh-HK)': {
      '--fonts-sans': '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif',
    },
  },
  themes: {
    light: {
      semanticTokens: {
        borderWidths: {
          divider: {
            value: '{borderWidths.1}',
          },
          emphasis: {
            value: '{borderWidths.2}',
          },
          focus: {
            value: '{borderWidths.2}',
          },
          none: {
            value: '{borderWidths.0}',
          },
        },
        colors: {
          bg: {
            canvas: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            neutral: {
              subtle: {
                value: '{colors.neutral.50}',
              },
              muted: {
                value: '{colors.neutral.100}',
              },
            },
            inverse: {
              default: {
                value: '{colors.neutral.900}',
              },
            },
            raised: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            overlay: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            sunken: {
              default: {
                value: '{colors.neutral.100}',
              },
            },
            transparent: {
              default: {
                value: '{colors.transparent}',
              },
            },
            primary: {
              default: {
                value: '{colors.blue.600}',
              },
              hover: {
                value: '{colors.blue.700}',
              },
              active: {
                value: '{colors.blue.800}',
              },
              disabled: {
                value: '{colors.blue.200}',
              },
              subtle: {
                value: '{colors.blue.50}',
              },
            },
            secondary: {
              default: {
                value: '{colors.neutral.200}',
              },
              hover: {
                value: '{colors.neutral.300}',
              },
              active: {
                value: '{colors.neutral.400}',
              },
              disabled: {
                value: '{colors.neutral.50}',
              },
            },
            success: {
              default: {
                value: '{colors.green.700}',
              },
              hover: {
                value: '{colors.green.800}',
              },
              active: {
                value: '{colors.green.900}',
              },
              subtle: {
                value: '{colors.green.50}',
              },
            },
            info: {
              default: {
                value: '{colors.cyan.700}',
              },
              hover: {
                value: '{colors.cyan.800}',
              },
              active: {
                value: '{colors.cyan.900}',
              },
              subtle: {
                value: '{colors.cyan.50}',
              },
            },
            warning: {
              default: {
                value: '{colors.amber.700}',
              },
              hover: {
                value: '{colors.amber.800}',
              },
              active: {
                value: '{colors.amber.900}',
              },
              subtle: {
                value: '{colors.amber.50}',
              },
            },
            error: {
              default: {
                value: '{colors.red.600}',
              },
              hover: {
                value: '{colors.red.700}',
              },
              active: {
                value: '{colors.red.800}',
              },
              subtle: {
                value: '{colors.red.50}',
              },
            },
            selection: {
              default: {
                value: '{colors.blue.100}',
              },
            },
            accentRed: {
              default: {
                value: '{colors.red.600}',
              },
              subtle: {
                value: '{colors.red.50}',
              },
            },
            accentOrange: {
              default: {
                value: '{colors.orange.700}',
              },
              subtle: {
                value: '{colors.orange.50}',
              },
            },
            accentAmber: {
              default: {
                value: '{colors.amber.700}',
              },
              subtle: {
                value: '{colors.amber.50}',
              },
            },
            accentOlive: {
              default: {
                value: '{colors.olive.700}',
              },
              subtle: {
                value: '{colors.olive.50}',
              },
            },
            accentGreen: {
              default: {
                value: '{colors.green.700}',
              },
              subtle: {
                value: '{colors.green.50}',
              },
            },
            accentCyan: {
              default: {
                value: '{colors.cyan.700}',
              },
              subtle: {
                value: '{colors.cyan.50}',
              },
            },
            accentSky: {
              default: {
                value: '{colors.sky.700}',
              },
              subtle: {
                value: '{colors.sky.50}',
              },
            },
            accentBlue: {
              default: {
                value: '{colors.blue.700}',
              },
              subtle: {
                value: '{colors.blue.50}',
              },
            },
            accentViolet: {
              default: {
                value: '{colors.violet.700}',
              },
              subtle: {
                value: '{colors.violet.50}',
              },
            },
            accentPink: {
              default: {
                value: '{colors.pink.700}',
              },
              subtle: {
                value: '{colors.pink.50}',
              },
            },
          },
          fg: {
            neutral: {
              default: {
                value: '{colors.neutral.800}',
              },
              muted: {
                value: '{colors.neutral.700}',
              },
              subtle: {
                value: '{colors.neutral.650}',
              },
              disabled: {
                value: '{colors.neutral.500}',
              },
            },
            onEmphasis: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            onPrimary: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            primary: {
              default: {
                value: '{colors.blue.600}',
              },
            },
            onSecondary: {
              default: {
                value: '{colors.neutral.800}',
              },
            },
            onSuccess: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            success: {
              inverse: {
                value: '{colors.green.400}',
              },
              default: {
                value: '{colors.green.700}',
              },
            },
            onInfo: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            info: {
              inverse: {
                value: '{colors.cyan.400}',
              },
              default: {
                value: '{colors.cyan.700}',
              },
            },
            onWarning: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            warning: {
              inverse: {
                value: '{colors.amber.400}',
              },
              default: {
                value: '{colors.amber.700}',
              },
            },
            onError: {
              default: {
                value: '{colors.neutral.0}',
              },
            },
            error: {
              inverse: {
                value: '{colors.red.400}',
              },
              default: {
                value: '{colors.red.600}',
              },
            },
            accentAmber: {
              default: {
                value: '{colors.amber.700}',
              },
              muted: {
                value: '{colors.amber.500}',
              },
            },
            selection: {
              default: {
                value: '{colors.blue.900}',
              },
            },
            accentRed: {
              default: {
                value: '{colors.red.600}',
              },
              muted: {
                value: '{colors.red.500}',
              },
            },
            accentOrange: {
              default: {
                value: '{colors.orange.700}',
              },
              muted: {
                value: '{colors.orange.500}',
              },
            },
            accentOlive: {
              default: {
                value: '{colors.olive.700}',
              },
              muted: {
                value: '{colors.olive.500}',
              },
            },
            accentGreen: {
              default: {
                value: '{colors.green.700}',
              },
              muted: {
                value: '{colors.green.500}',
              },
            },
            accentCyan: {
              default: {
                value: '{colors.cyan.700}',
              },
              muted: {
                value: '{colors.cyan.500}',
              },
            },
            accentSky: {
              default: {
                value: '{colors.sky.700}',
              },
              muted: {
                value: '{colors.sky.500}',
              },
            },
            accentBlue: {
              default: {
                value: '{colors.blue.700}',
              },
              muted: {
                value: '{colors.blue.500}',
              },
            },
            accentViolet: {
              default: {
                value: '{colors.violet.700}',
              },
              muted: {
                value: '{colors.violet.500}',
              },
            },
            accentPink: {
              default: {
                value: '{colors.pink.700}',
              },
              muted: {
                value: '{colors.pink.500}',
              },
            },
          },
          border: {
            neutral: {
              default: {
                value: '{colors.neutral.400}',
              },
              muted: {
                value: '{colors.neutral.300}',
              },
              subtle: {
                value: '{colors.neutral.300}',
              },
              strong: {
                value: '{colors.neutral.600}',
              },
            },
            focus: {
              default: {
                value: '{colors.blue.600}',
              },
              muted: {
                value: '{colors.blue.400}',
              },
            },
            success: {
              default: {
                value: '{colors.green.100}',
              },
            },
            info: {
              default: {
                value: '{colors.cyan.100}',
              },
            },
            warning: {
              default: {
                value: '{colors.amber.100}',
              },
            },
            error: {
              default: {
                value: '{colors.red.100}',
              },
            },
          },
        },
        shadows: {
          flat: {
            value: '{shadows.none}',
          },
          raised: {
            value: '{shadows.sm}',
          },
          overlay: {
            value: '{shadows.md}',
          },
          modal: {
            value: '{shadows.xl}',
          },
          notification: {
            value: '{shadows.lg}',
          },
        },
        durations: {
          interaction: {
            value: {
              base: '{durations.fast}',
              _motionReduce: '{durations.instant}',
            },
          },
          reveal: {
            value: {
              base: '{durations.normal}',
              _motionReduce: '{durations.instant}',
            },
          },
          expand: {
            value: {
              base: '{durations.slow}',
              _motionReduce: '{durations.instant}',
            },
          },
        },
        easings: {
          interaction: {
            value: {
              base: '{easings.standard}',
              _motionReduce: '{easings.linear}',
            },
          },
          enter: {
            value: {
              base: '{easings.decelerate}',
              _motionReduce: '{easings.linear}',
            },
          },
          exit: {
            value: {
              base: '{easings.accelerate}',
              _motionReduce: '{easings.linear}',
            },
          },
          continuous: {
            value: {
              base: '{easings.linear}',
              _motionReduce: '{easings.linear}',
            },
          },
        },
        radii: {
          control: {
            value: '{radii.sm}',
          },
          surface: {
            value: '{radii.lg}',
          },
          overlay: {
            value: '{radii.sm}',
          },
          panel: {
            value: '{radii.lg}',
          },
          inset: {
            value: '{radii.xs}',
          },
          pill: {
            value: '{radii.full}',
          },
          sharp: {
            value: '{radii.none}',
          },
        },
        sizes: {
          target: {
            minimum: {
              value: '{sizes.6}',
            },
            comfortable: {
              value: '{sizes.11}',
            },
          },
          control: {
            xs: {
              value: '{sizes.6}',
            },
            sm: {
              value: '{sizes.7}',
            },
            md: {
              value: '{sizes.8}',
            },
            lg: {
              value: '{sizes.10}',
            },
            xl: {
              value: '{sizes.12}',
            },
          },
          icon: {
            xs: {
              value: '{sizes.3}',
            },
            sm: {
              value: '{sizes.4}',
            },
            md: {
              value: '{sizes.5}',
            },
            lg: {
              value: '{sizes.6}',
            },
            xl: {
              value: '{sizes.8}',
            },
          },
          surface: {
            overlayMin: {
              value: '{sizes.48}',
            },
            overlayMax: {
              value: '{sizes.80}',
            },
            modal: {
              value: '{sizes.120}',
            },
          },
          none: {
            value: '{sizes.0}',
          },
          fill: {
            value: '{sizes.full}',
          },
          notification: {
            toastMax: {
              value: '{sizes.96}',
            },
            snackbarMin: {
              value: '{sizes.64}',
            },
            snackbarMax: {
              value: '{sizes.80}',
            },
            statusBar: {
              value: '{sizes.1}',
            },
          },
        },
        spacing: {
          padding: {
            control: {
              value: '{spacing.2}',
            },
            surface: {
              value: '{spacing.4}',
            },
            overlay: {
              value: '{spacing.3}',
            },
            compact: {
              value: '{spacing.1}',
            },
            none: {
              value: '{spacing.0}',
            },
            container: {
              value: '{spacing.6}',
            },
          },
          gap: {
            related: {
              value: '{spacing.2}',
            },
            distinct: {
              value: '{spacing.4}',
            },
            section: {
              value: '{spacing.8}',
            },
            inline: {
              value: '{spacing.1-5}',
            },
          },
          rhythm: {
            tight: {
              value: '{spacing.3}',
            },
            normal: {
              value: '{spacing.6}',
            },
            loose: {
              value: '{spacing.12}',
            },
          },
        },
      },
    },
    dark: {
      semanticTokens: {
        borderWidths: {
          divider: {
            value: '{borderWidths.1}',
          },
          emphasis: {
            value: '{borderWidths.2}',
          },
          focus: {
            value: '{borderWidths.2}',
          },
          none: {
            value: '{borderWidths.0}',
          },
        },
        colors: {
          bg: {
            canvas: {
              default: {
                value: '{colors.neutral.900}',
              },
            },
            neutral: {
              subtle: {
                value: '{colors.neutral.800}',
              },
              muted: {
                value: '{colors.neutral.700}',
              },
            },
            inverse: {
              default: {
                value: '{colors.neutral.1000}',
              },
            },
            raised: {
              default: {
                value: '{colors.neutral.750}',
              },
            },
            overlay: {
              default: {
                value: '{colors.neutral.700}',
              },
            },
            sunken: {
              default: {
                value: '{colors.neutral.950}',
              },
            },
            transparent: {
              default: {
                value: '{colors.transparent}',
              },
            },
            primary: {
              default: {
                value: '{colors.blue.300}',
              },
              hover: {
                value: '{colors.blue.200}',
              },
              active: {
                value: '{colors.blue.400}',
              },
              disabled: {
                value: '{colors.blue.950}',
              },
              subtle: {
                value: '{colors.blue.900}',
              },
            },
            secondary: {
              default: {
                value: '{colors.neutral.800}',
              },
              hover: {
                value: '{colors.neutral.700}',
              },
              active: {
                value: '{colors.neutral.650}',
              },
              disabled: {
                value: '{colors.neutral.800}',
              },
            },
            success: {
              default: {
                value: '{colors.green.300}',
              },
              hover: {
                value: '{colors.green.200}',
              },
              active: {
                value: '{colors.green.400}',
              },
              subtle: {
                value: '{colors.green.900}',
              },
            },
            info: {
              default: {
                value: '{colors.cyan.300}',
              },
              hover: {
                value: '{colors.cyan.200}',
              },
              active: {
                value: '{colors.cyan.400}',
              },
              subtle: {
                value: '{colors.cyan.900}',
              },
            },
            warning: {
              default: {
                value: '{colors.amber.300}',
              },
              hover: {
                value: '{colors.amber.200}',
              },
              active: {
                value: '{colors.amber.400}',
              },
              subtle: {
                value: '{colors.amber.900}',
              },
            },
            error: {
              default: {
                value: '{colors.red.300}',
              },
              hover: {
                value: '{colors.red.200}',
              },
              active: {
                value: '{colors.red.400}',
              },
              subtle: {
                value: '{colors.red.900}',
              },
            },
            selection: {
              default: {
                value: '{colors.blue.900}',
              },
            },
            accentRed: {
              default: {
                value: '{colors.red.300}',
              },
              subtle: {
                value: '{colors.red.900}',
              },
            },
            accentOrange: {
              default: {
                value: '{colors.orange.300}',
              },
              subtle: {
                value: '{colors.orange.900}',
              },
            },
            accentAmber: {
              default: {
                value: '{colors.amber.300}',
              },
              subtle: {
                value: '{colors.amber.900}',
              },
            },
            accentOlive: {
              default: {
                value: '{colors.olive.300}',
              },
              subtle: {
                value: '{colors.olive.900}',
              },
            },
            accentGreen: {
              default: {
                value: '{colors.green.300}',
              },
              subtle: {
                value: '{colors.green.900}',
              },
            },
            accentCyan: {
              default: {
                value: '{colors.cyan.300}',
              },
              subtle: {
                value: '{colors.cyan.900}',
              },
            },
            accentSky: {
              default: {
                value: '{colors.sky.300}',
              },
              subtle: {
                value: '{colors.sky.900}',
              },
            },
            accentBlue: {
              default: {
                value: '{colors.blue.300}',
              },
              subtle: {
                value: '{colors.blue.900}',
              },
            },
            accentViolet: {
              default: {
                value: '{colors.violet.300}',
              },
              subtle: {
                value: '{colors.violet.900}',
              },
            },
            accentPink: {
              default: {
                value: '{colors.pink.300}',
              },
              subtle: {
                value: '{colors.pink.900}',
              },
            },
          },
          fg: {
            neutral: {
              default: {
                value: '{colors.neutral.100}',
              },
              muted: {
                value: '{colors.neutral.300}',
              },
              subtle: {
                value: '{colors.neutral.400}',
              },
              disabled: {
                value: '{colors.neutral.600}',
              },
            },
            onEmphasis: {
              default: {
                value: '{colors.neutral.100}',
              },
            },
            onPrimary: {
              default: {
                value: '{colors.neutral.950}',
              },
            },
            primary: {
              default: {
                value: '{colors.blue.200}',
              },
            },
            onSecondary: {
              default: {
                value: '{colors.neutral.100}',
              },
            },
            onSuccess: {
              default: {
                value: '{colors.neutral.950}',
              },
            },
            success: {
              inverse: {
                value: '{colors.green.400}',
              },
              default: {
                value: '{colors.green.200}',
              },
            },
            onInfo: {
              default: {
                value: '{colors.neutral.950}',
              },
            },
            info: {
              inverse: {
                value: '{colors.cyan.400}',
              },
              default: {
                value: '{colors.cyan.200}',
              },
            },
            onWarning: {
              default: {
                value: '{colors.neutral.950}',
              },
            },
            warning: {
              inverse: {
                value: '{colors.amber.400}',
              },
              default: {
                value: '{colors.amber.200}',
              },
            },
            onError: {
              default: {
                value: '{colors.neutral.950}',
              },
            },
            error: {
              inverse: {
                value: '{colors.red.400}',
              },
              default: {
                value: '{colors.red.200}',
              },
            },
            accentAmber: {
              default: {
                value: '{colors.amber.300}',
              },
              muted: {
                value: '{colors.amber.400}',
              },
            },
            selection: {
              default: {
                value: '{colors.blue.100}',
              },
            },
            accentRed: {
              default: {
                value: '{colors.red.300}',
              },
              muted: {
                value: '{colors.red.400}',
              },
            },
            accentOrange: {
              default: {
                value: '{colors.orange.300}',
              },
              muted: {
                value: '{colors.orange.400}',
              },
            },
            accentOlive: {
              default: {
                value: '{colors.olive.300}',
              },
              muted: {
                value: '{colors.olive.400}',
              },
            },
            accentGreen: {
              default: {
                value: '{colors.green.300}',
              },
              muted: {
                value: '{colors.green.400}',
              },
            },
            accentCyan: {
              default: {
                value: '{colors.cyan.300}',
              },
              muted: {
                value: '{colors.cyan.400}',
              },
            },
            accentSky: {
              default: {
                value: '{colors.sky.300}',
              },
              muted: {
                value: '{colors.sky.400}',
              },
            },
            accentBlue: {
              default: {
                value: '{colors.blue.300}',
              },
              muted: {
                value: '{colors.blue.400}',
              },
            },
            accentViolet: {
              default: {
                value: '{colors.violet.300}',
              },
              muted: {
                value: '{colors.violet.400}',
              },
            },
            accentPink: {
              default: {
                value: '{colors.pink.300}',
              },
              muted: {
                value: '{colors.pink.400}',
              },
            },
          },
          border: {
            neutral: {
              default: {
                value: '{colors.neutral.650}',
              },
              muted: {
                value: '{colors.neutral.800}',
              },
              subtle: {
                value: '{colors.neutral.650}',
              },
              strong: {
                value: '{colors.neutral.500}',
              },
            },
            focus: {
              default: {
                value: '{colors.blue.400}',
              },
              muted: {
                value: '{colors.blue.400}',
              },
            },
            success: {
              default: {
                value: '{colors.green.800}',
              },
            },
            info: {
              default: {
                value: '{colors.cyan.800}',
              },
            },
            warning: {
              default: {
                value: '{colors.amber.800}',
              },
            },
            error: {
              default: {
                value: '{colors.red.800}',
              },
            },
          },
        },
        shadows: {
          flat: {
            value: '{shadows.none}',
          },
          raised: {
            value: '{shadows.sm}',
          },
          overlay: {
            value: '{shadows.md}',
          },
          modal: {
            value: '{shadows.xl}',
          },
          notification: {
            value: '{shadows.lg}',
          },
        },
        durations: {
          interaction: {
            value: {
              base: '{durations.fast}',
              _motionReduce: '{durations.instant}',
            },
          },
          reveal: {
            value: {
              base: '{durations.normal}',
              _motionReduce: '{durations.instant}',
            },
          },
          expand: {
            value: {
              base: '{durations.slow}',
              _motionReduce: '{durations.instant}',
            },
          },
        },
        easings: {
          interaction: {
            value: {
              base: '{easings.standard}',
              _motionReduce: '{easings.linear}',
            },
          },
          enter: {
            value: {
              base: '{easings.decelerate}',
              _motionReduce: '{easings.linear}',
            },
          },
          exit: {
            value: {
              base: '{easings.accelerate}',
              _motionReduce: '{easings.linear}',
            },
          },
          continuous: {
            value: {
              base: '{easings.linear}',
              _motionReduce: '{easings.linear}',
            },
          },
        },
        radii: {
          control: {
            value: '{radii.sm}',
          },
          surface: {
            value: '{radii.lg}',
          },
          overlay: {
            value: '{radii.sm}',
          },
          panel: {
            value: '{radii.lg}',
          },
          inset: {
            value: '{radii.xs}',
          },
          pill: {
            value: '{radii.full}',
          },
          sharp: {
            value: '{radii.none}',
          },
        },
        sizes: {
          target: {
            minimum: {
              value: '{sizes.6}',
            },
            comfortable: {
              value: '{sizes.11}',
            },
          },
          control: {
            xs: {
              value: '{sizes.6}',
            },
            sm: {
              value: '{sizes.7}',
            },
            md: {
              value: '{sizes.8}',
            },
            lg: {
              value: '{sizes.10}',
            },
            xl: {
              value: '{sizes.12}',
            },
          },
          icon: {
            xs: {
              value: '{sizes.3}',
            },
            sm: {
              value: '{sizes.4}',
            },
            md: {
              value: '{sizes.5}',
            },
            lg: {
              value: '{sizes.6}',
            },
            xl: {
              value: '{sizes.8}',
            },
          },
          surface: {
            overlayMin: {
              value: '{sizes.48}',
            },
            overlayMax: {
              value: '{sizes.80}',
            },
            modal: {
              value: '{sizes.120}',
            },
          },
          none: {
            value: '{sizes.0}',
          },
          fill: {
            value: '{sizes.full}',
          },
          notification: {
            toastMax: {
              value: '{sizes.96}',
            },
            snackbarMin: {
              value: '{sizes.64}',
            },
            snackbarMax: {
              value: '{sizes.80}',
            },
            statusBar: {
              value: '{sizes.1}',
            },
          },
        },
        spacing: {
          padding: {
            control: {
              value: '{spacing.2}',
            },
            surface: {
              value: '{spacing.4}',
            },
            overlay: {
              value: '{spacing.3}',
            },
            compact: {
              value: '{spacing.1}',
            },
            none: {
              value: '{spacing.0}',
            },
            container: {
              value: '{spacing.6}',
            },
          },
          gap: {
            related: {
              value: '{spacing.2}',
            },
            distinct: {
              value: '{spacing.4}',
            },
            section: {
              value: '{spacing.8}',
            },
            inline: {
              value: '{spacing.1-5}',
            },
          },
          rhythm: {
            tight: {
              value: '{spacing.3}',
            },
            normal: {
              value: '{spacing.6}',
            },
            loose: {
              value: '{spacing.12}',
            },
          },
        },
      },
    },
  },
  staticCss: {
    themes: ['light', 'dark'],
  },
};

export default defineConfig({
  presets: ['@pandacss/preset-base'],
  ...tokens,
  preflight: true,
  include: ['./src/**/*.{ts,tsx}'],
  exclude: [],
  outdir: 'styled-system',
  outExtension: 'js',
  forceImportExtension: true,
  jsxFramework: 'react',
  strictTokens: true,
  strictPropertyValues: true,
});
