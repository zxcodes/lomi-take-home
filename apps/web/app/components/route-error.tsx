import { AlertCircleIcon, ArrowLeft01Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link, useLocation } from "@tanstack/react-router";

import { Alert, AlertContent, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

/**
 * A route that could not load its data. Trying again reloads the URL: the loader runs from a
 * clean cache on the server, which is the one path that always re-runs it.
 */
export function RouteError({ title, message }: { title: string; message: string }) {
  const location = useLocation();
  return (
    <main className="mx-auto flex w-full max-w-300 flex-col gap-5 p-6">
      <Card variant="padded">
        <Alert tone="danger">
          <HugeiconsIcon icon={AlertCircleIcon} strokeWidth={1.75} />
          <AlertContent>
            <AlertTitle>{title}</AlertTitle>
            <AlertDescription>{message}</AlertDescription>
            <div className="mt-3 flex gap-2">
              <Button variant="outline" size="sm" asChild>
                <a href={location.href}>
                  <HugeiconsIcon icon={RefreshIcon} strokeWidth={1.75} />
                  Try again
                </a>
              </Button>
              {location.pathname === "/" ? null : (
                <Button variant="ghost" size="sm" asChild>
                  <Link to="/">
                    <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={1.75} />
                    Documents
                  </Link>
                </Button>
              )}
            </div>
          </AlertContent>
        </Alert>
      </Card>
    </main>
  );
}
