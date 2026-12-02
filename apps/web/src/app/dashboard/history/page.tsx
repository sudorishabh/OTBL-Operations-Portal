import { PageWrapper } from "@/components/wrapper/page-wrapper";
import { sectionTrail } from "@/lib/breadcrumbs";
import { AdminRoute } from "@/components/auth";
import HistoryPage from "@/components/history/history-page";

const page = () => {
  return (
    <AdminRoute>
      <PageWrapper
        breadcrumbs={sectionTrail("history")}
        title='History'
        description='Every change made in the portal: who added, edited or deleted what, and when'>
        <HistoryPage />
      </PageWrapper>
    </AdminRoute>
  );
};

export default page;
