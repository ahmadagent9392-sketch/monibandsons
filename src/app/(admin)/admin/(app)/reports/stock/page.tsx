import { StockReport } from "../stock-report";

export default async function StockOnHandPage({ searchParams }: PageProps<"/admin/reports/stock">) {
  const params = await searchParams;
  return (
    <StockReport
      title="Stock on hand"
      path="/admin/reports/stock"
      lowOnly={false}
      branchParam={params.branch}
    />
  );
}
