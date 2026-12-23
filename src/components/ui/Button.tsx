import React from 'react';

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'soft' | 'ghost' | 'danger';
};

const VARIANTS = {
  primary: 'bg-accent text-on-accent hover:bg-accent-hover font-semibold',
  soft: 'btn-soft text-fg font-medium',
  ghost: 'text-muted hover:text-fg hover:bg-subtle font-medium',
  danger: 'bg-danger text-white hover:brightness-110 font-semibold',
};

export const Button: React.FC<ButtonProps> = ({ variant = 'soft', className = '', type = 'button', ...rest }) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center gap-2 min-h-10 px-4 rounded-full text-sm whitespace-nowrap transition-[color,background-color,filter,opacity] disabled:opacity-40 disabled:pointer-events-none ${VARIANTS[variant]} ${className}`}
    {...rest}
  />
);

type IconButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> & {
  /** Что делает кнопка: читается вслух и показывается при наведении */
  label: string;
};

/** Кнопка-значок. Область нажатия 40×40, даже если значок маленький. */
export const IconButton: React.FC<IconButtonProps> = ({ label, className = '', type = 'button', ...rest }) => (
  <button
    type={type}
    aria-label={label}
    title={label}
    className={`shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full text-muted hover:text-fg hover:bg-subtle transition-colors disabled:opacity-40 disabled:pointer-events-none ${className}`}
    {...rest}
  />
);
