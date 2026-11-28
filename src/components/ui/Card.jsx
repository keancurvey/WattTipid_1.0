export default function Card({ as: Tag = 'div', interactive = false, padding = 'md', className = '', ...rest }) {
  const classes = ['card', `card--pad-${padding}`, interactive && 'card--interactive', className].filter(Boolean).join(' ');
  return <Tag className={classes} {...rest} />;
}
