import { Component } from 'react';
import { Button } from './ui/Button.jsx';
import { Card } from './ui/Card.jsx';

export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-bg px-4 py-8">
          <div className="w-full max-w-[440px]">
            <Card className="text-center">
              <h1 className="text-[20px] font-semibold text-ink">
                Something went wrong
              </h1>
              <p className="mt-2 text-[14px] text-text-muted">
                An unexpected error interrupted this page. Please reload and try again.
              </p>
              <div className="mt-5 flex justify-center">
                <Button
                  size={this.props.buttonSize || 'customer'}
                  onClick={() => window.location.reload()}
                >
                  Reload
                </Button>
              </div>
            </Card>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
