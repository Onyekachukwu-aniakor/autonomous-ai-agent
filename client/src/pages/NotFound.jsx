import { Link } from 'react-router';

export default function NotFound() {
  return (
    <section>
      <h1 className="title">Page not found</h1>
      <Link to="/" className="mt-4 inline-block text-link underline">
        Back to the home page
      </Link>
    </section>
  );
}
