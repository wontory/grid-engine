import type { InputHTMLAttributes } from "react";

import { css, cx } from "../../styled-system/css/index.js";
import type { Size } from "./styles";
import { field, fieldSize } from "./styles";

const sizes = { xs: css(field, fieldSize.xs), sm: css(field, fieldSize.sm) };

export interface InputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: Size;
}

export function Input({ size = "sm", className, ...props }: InputProps) {
  return <input {...props} className={cx(sizes[size], className)} />;
}
