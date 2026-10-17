import { StockReport } from "../stock-report";

export default async function LowStockPage({ searchParams }: PageProps<"/admin/reports/low-stock">) {
  const params = await searchParams;
  return (
    <StockReport
      title="Low stock"
      path="/admin/reports/low-stock"
      lowOnly
      branchParam={params.branch}
    />
  );
}
