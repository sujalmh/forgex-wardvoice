import { ReportPrint } from "../pdf-engine";
import { DEFAULT_TEMPLATE_ID, getTemplate } from "@/lib/templates/registry";

export function DischargeGeneralV1({ data, hospitalName }: { data: Record<string, string | null>; hospitalName: string }) {
  return <ReportPrint template={getTemplate(DEFAULT_TEMPLATE_ID)} data={data} hospitalName={hospitalName} />;
}
