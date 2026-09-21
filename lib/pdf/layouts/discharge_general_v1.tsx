import { ReportPrint } from "../pdf-engine";
import { getTemplate } from "@/lib/templates/registry";
import schema from "@/lib/templates/discharge_general_v1.schema.json";

export function DischargeGeneralV1({ data, hospitalName }: { data: Record<string, string | null>; hospitalName: string }) {
  return <ReportPrint template={getTemplate(schema.id)} data={data} hospitalName={hospitalName} />;
}
