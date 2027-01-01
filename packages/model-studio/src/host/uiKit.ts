/**
 * The design-system primitives a host lends the Studio. The props are the subset the Studio uses,
 * structurally the web's `components/Select`, `ui/Button`, `ui/Field`, `ui/SegmentedControl`,
 * `ui/Badge` and `charts/BarChart` — which both the web and the VS Code webview mount (the
 * webview compiles the same frontend sources).
 */
import type { ButtonHTMLAttributes, ComponentType, CSSProperties, HTMLAttributes, ReactNode } from 'react';

export interface StudioSelectChangeEvent {
  target: { value: string };
  stopPropagation: () => void;
}

export interface StudioSelectProps {
  value?: string | number;
  onChange?: (event: StudioSelectChangeEvent) => void;
  disabled?: boolean;
  id?: string;
  title?: string;
  style?: CSSProperties;
  className?: string;
  'aria-label'?: string;
  children?: ReactNode;
}

export type StudioButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  block?: boolean;
  loading?: boolean;
};

export interface StudioSegmentedOption<T extends string> {
  value: T;
  label: string;
  /** A design-system icon name: the option is its icon until it is chosen. Left out where the text IS the value. */
  icon?: string;
}

export interface StudioSegmentedProps<T extends string> {
  options: readonly StudioSegmentedOption<T>[];
  value: T;
  onChange: (next: T) => void;
  ariaLabel: string;
  block?: boolean;
}

export type StudioBadgeTone = 'neutral' | 'accent' | 'info' | 'success' | 'warning' | 'danger';

export type StudioBadgeProps = { tone?: StudioBadgeTone; dot?: boolean; children: ReactNode } & HTMLAttributes<HTMLSpanElement>;

export interface StudioBarDatum {
  key: string;
  label: string;
  value: number;
  secondary?: number;
  color?: string;
}

export interface StudioBarChartProps {
  data: StudioBarDatum[];
  formatValue?: (value: number) => string;
  monochrome?: boolean;
  maxRows?: number;
  labelWidth?: number;
  ariaLabel?: string;
}

export interface StudioUiKit {
  Select: ComponentType<StudioSelectProps>;
  Button: ComponentType<StudioButtonProps>;
  LabelField: ComponentType<{ label: ReactNode; children: ReactNode }>;
  SegmentedControl: <T extends string>(props: StudioSegmentedProps<T>) => ReactNode;
  Badge: ComponentType<StudioBadgeProps>;
  BarChart: ComponentType<StudioBarChartProps>;
}
