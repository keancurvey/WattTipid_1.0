// Real page layout used by every screen: one heading, then the content.
export default function Page({ title, children, level = 1 }) {
  const Heading = level === 2 ? 'h2' : 'h1';
  return (
    <div className="page">
      <Heading className="page__title">{title}</Heading>
      {children}
    </div>
  );
}
