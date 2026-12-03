"use client";

import { ConnectionNotice } from "@/components/connection-notice";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return <main className="route-loading"><ConnectionNotice retry={retry} /></main>;
}
