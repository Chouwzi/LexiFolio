export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel: string;
  id?: string;
}

export function Switch({ checked, onChange, ariaLabel, id }: SwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      className="apple-switch"
      onClick={() => onChange(!checked)}
    />
  );
}
