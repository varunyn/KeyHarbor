import { WorkspaceSidebar } from "../renderer/ui/workspace-sidebar";
import { openProjectInPlace } from "./project-navigation";

export const ProjectSidebar = ({
  indexOpen,
  closeSidebar,
  projectName,
}: {
  indexOpen: boolean;
  closeSidebar: () => void;
  projectName: string;
}) => (
  <WorkspaceSidebar
    activePage="project"
    activeProject={projectName}
    open={indexOpen}
    onClose={closeSidebar}
    onOpenProject={openProjectInPlace}
  />
);
