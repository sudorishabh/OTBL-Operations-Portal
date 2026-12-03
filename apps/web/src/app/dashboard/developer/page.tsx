import { Suspense } from "react";
import { PageWrapper } from "@/components/wrapper/page-wrapper";
import { sectionTrail } from "@/lib/breadcrumbs";
import { DeveloperRoute } from "@/components/auth";
import DeveloperPage from "@/components/developer/developer-page";

const page = () => {
  return (
    <DeveloperRoute>
      <PageWrapper
        breadcrumbs={sectionTrail("developer")}
        title='Developer'
        description='The database and server at a glance, every table to browse, bulk edits and deletes, resets and sign-ins'>
        <Suspense>
          <DeveloperPage />
        </Suspense>
      </PageWrapper>
    </DeveloperRoute>
  );
};

export default page;
