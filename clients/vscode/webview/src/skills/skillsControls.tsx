/** The Skills screen's small controls, styled by the shared sheet under `.bf-skills`. */
import type { ReactNode } from 'react';

export function Btn({ label, onClick, tone, disabled }: { label: string; onClick: () => void; tone?: 'secondary' | 'danger'; disabled?: boolean }) {
  return <button type="button" className={tone ?? ''} onClick={onClick} disabled={disabled}>{label}</button>;
}

export function Check({ label, checked, onChange, disabled }: { label: ReactNode; checked: boolean; onChange: (on: boolean) => void; disabled?: boolean }) {
  return <label><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}

export function TextField({ label, value, onChange, type, placeholder }: { label: string; value: string; onChange: (value: string) => void; type?: 'text' | 'password'; placeholder?: string }) {
  return (
    <label className="block">{label}
      <input type={type ?? 'text'} value={value} placeholder={placeholder ?? ''} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}
