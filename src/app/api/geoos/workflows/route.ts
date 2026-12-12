// GEO OS workflow templates: read-only catalogue of the five runnable
// department playbooks with their typed input schemas and step names.
import { WORKFLOW_TEMPLATES } from "@/lib/geoos/workflows";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json({
    count: WORKFLOW_TEMPLATES.length,
    workflows: WORKFLOW_TEMPLATES.map((t) => ({
      id: t.id,
      department: t.department,
      departmentName: t.departmentName,
      name: t.name,
      description: t.description,
      inputs: t.inputs,
      steps: t.steps,
      catalogueRefs: t.catalogueRefs,
    })),
  });
}
