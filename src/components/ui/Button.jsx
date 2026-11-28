// variant: primary | secondary (calm actions only) | ghost | danger (alert, resolve, destructive actions)
export default function Button({
  as: Tag = 'button',
  variant = 'primary',
  icon: Icon,
  fullWidth = false,
  className = '',
  children,
  ...rest
}) {
  const props = Tag === 'button' ? { type: 'button', ...rest } : rest;
  const classes = ['btn', `btn--${variant}`, fullWidth && 'btn--full', className].filter(Boolean).join(' ');
  return (
    <Tag className={classes} {...props}>
      {Icon && <Icon className="btn__icon" aria-hidden="true" />}
      <span>{children}</span>
    </Tag>
  );
}
