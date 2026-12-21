import { Link } from 'react-router-dom';
import { Button, Card } from '../../shared/components/ui/index.js';

export function NotFoundPage() {
  return (
    <div className="mx-auto max-w-[480px] py-8">
      <Card className="text-center">
        <h1 className="text-[24px] font-semibold text-ink">Page not found</h1>
        <p className="mt-2 text-[16px] text-text-muted">
          The page you requested does not exist.
        </p>
        <div className="mt-6">
          <Link to="/" className="block">
            <Button variant="primary" size="customer" fullWidth>
              Back to loan lookup
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
