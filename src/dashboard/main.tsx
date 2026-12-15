import React from "react";

import { mountRenderer } from "../renderer/mount";
import { RendererProviders } from "../renderer/providers";
import { cn } from "../renderer/ui/utils";
import { nativeWindowStyles } from "../renderer/window-chrome";
import { DashboardDialog } from "./dashboard-dialog";
import { t } from "./dashboard-display";
import { DashboardHeader } from "./dashboard-header";
import { DashboardSidebar } from "./dashboard-sidebar";
import { HomeFolderImport } from "./folder-import";
import { ProjectCollection } from "./project-collection";
import { ProjectFilters } from "./project-filters";
import { StatisticsStrip } from "./statistics-strip";
import { useDashboard } from "./use-dashboard";

const App = () => {
  const dashboard = useDashboard();
  const {
    appRef,
    sidebarOpen,
    menu,
    setMenu,
    loadVaults,
    activeVault,
    vaults,
    switchVault,
    openDialog,
    removeVault,
    projects,
    dialogStateRef,
    closeSidebar,
    showStatistics,
    statistics,
    loadState,
    activeVaultId,
    dialog,
    dialogRef,
    form,
    actionBusy,
    closeDialog,
    setField,
    browseFolder,
    submitProject,
    submitVaultCreate,
    submitVaultImport,
    submitVaultRename,
    confirmationDialog,
  } = dashboard;
  const openCreateVault = (trigger?: HTMLElement | null) =>
    openDialog("create-vault", trigger);
  const openImportVault = (trigger?: HTMLElement | null) =>
    openDialog("import-vault", trigger);

  return (
    <div
      className={cn(
        "dash-app bg-background text-foreground flex h-dvh overflow-hidden font-sans",
        nativeWindowStyles.canvas
      )}
      ref={appRef}
    >
      <DashboardSidebar
        sidebarOpen={sidebarOpen}
        menu={menu}
        setMenu={setMenu}
        loadVaults={loadVaults}
        activeVault={activeVault}
        vaults={vaults}
        switchVault={switchVault}
        openDialog={openDialog}
        removeVault={removeVault}
        openCreateVault={openCreateVault}
        openImportVault={openImportVault}
        projects={projects}
        favorites={dashboard.favorites}
        lock={dashboard.lock}
        closeSidebar={closeSidebar}
        dialogStateRef={dialogStateRef}
      />
      <main className="dash-main bg-background flex min-w-0 flex-1 flex-col overflow-hidden">
        <DashboardHeader
          sidebarOpen={dashboard.sidebarOpen}
          toggleSidebar={dashboard.toggleSidebar}
          searchRef={dashboard.searchRef}
          search={dashboard.search}
          setSearch={dashboard.setSearch}
          actionBusy={dashboard.actionBusy}
          menu={dashboard.menu}
          setMenu={dashboard.setMenu}
          cliReady={dashboard.cliReady}
          cliInstalled={dashboard.cliInstalled}
          onCli={dashboard.handleCli}
          navigate={dashboard.navigate}
          openDialog={dashboard.openDialog}
        />
        <div className="dash-canvas flex-1 space-y-6 overflow-y-auto p-6 lg:p-8">
          <h1 className="dash-heading text-foreground text-2xl font-semibold tracking-tight">
            {t("dashboard.title")}
          </h1>
          {showStatistics && statistics && (
            <StatisticsStrip statistics={statistics} />
          )}
          <section
            className="dash-section space-y-4"
            aria-label={t("dashboard.a11y.sectionLabel")}
          >
            <ProjectFilters
              projectFilter={dashboard.projectFilter}
              setProjectFilter={dashboard.setProjectFilter}
              projects={dashboard.projects}
              favorites={dashboard.favorites}
              viewMode={dashboard.viewMode}
              setViewMode={dashboard.setViewMode}
              menu={dashboard.menu}
              setMenu={dashboard.setMenu}
              sortMode={dashboard.sortMode}
              setSortMode={dashboard.setSortMode}
            />
            <div id="projects-container">
              <ProjectCollection
                loadState={dashboard.loadState}
                refresh={dashboard.refresh}
                visibleProjects={dashboard.visibleProjects}
                projects={dashboard.projects}
                setSearch={dashboard.setSearch}
                setProjectFilter={dashboard.setProjectFilter}
                searchRef={dashboard.searchRef}
                openDialog={dashboard.openDialog}
                viewMode={dashboard.viewMode}
                accessTimes={dashboard.accessTimes}
                now={dashboard.now}
                favorites={dashboard.favorites}
                menu={dashboard.menu}
                toggleFavorite={dashboard.toggleFavorite}
                setMenu={dashboard.setMenu}
                closeMenus={dashboard.closeMenus}
                deleteProject={dashboard.deleteProject}
              />
            </div>
          </section>
          {loadState === "ready" && (
            <HomeFolderImport
              key={activeVaultId}
              projects={projects}
              onCreateProject={(trigger) => openDialog("project", trigger)}
            />
          )}
        </div>
      </main>
      <DashboardDialog
        dialog={dialog}
        dialogRef={dialogRef}
        form={form}
        actionBusy={actionBusy}
        onClose={closeDialog}
        onFieldChange={setField}
        onBrowseFolder={browseFolder}
        onSubmitProject={submitProject}
        onSubmitVaultCreate={submitVaultCreate}
        onSubmitVaultImport={submitVaultImport}
        onSubmitVaultRename={submitVaultRename}
      />
      {confirmationDialog}
    </div>
  );
};

const rootNode = document.querySelector<HTMLElement>("#dashboard-root");
if (!rootNode) {
  throw new Error("Missing Dashboard root element");
}
mountRenderer(
  rootNode,
  <RendererProviders>
    <App />
  </RendererProviders>
);
