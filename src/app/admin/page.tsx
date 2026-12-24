import { Suspense } from "react";
import { PageTitle, Panel } from "@/components/admin/ui";
import { requireStaff } from "@/lib/admin/staff";

export default function AdminHome() {
  return (
    <>
      <PageTitle title="Overview" />
      <Suspense fallback={null}>
        <Content />
      </Suspense>
    </>
  );
}

async function Content() {
  await requireStaff({ path: "/admin" });
  return (
    <Panel>
      <p className="text-lg text-muted">The numbers come in the next part: new and active farmers, animals, crossings, births, phones and jobs.</p>
    </Panel>
  );
}
