import { Link } from 'react-router-dom';
import { Button, Card } from '../../shared/components/ui/index.js';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-4 py-8">
      <div className="w-full max-w-[440px]">
        <Card className="text-center">
          <h1 className="text-[20px] font-semibold text-ink">Page not found</h1>
          <p className="mt-2 text-[14px] text-text-muted">
            The admin page you requested does not exist.
          </p>
          <div className="mt-5 flex justify-center">
            <Link to="/admin">
              <Button variant="primary" size="admin">
                Go to Dashboard
              </Button>
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
