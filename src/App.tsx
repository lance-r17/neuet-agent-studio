import React, { useEffect } from 'react';
import { MobileShell } from './components/mobile/MobileShell';
import { LeftSidebar } from './components/panels/LeftSidebar';
import { WorkspaceModals } from './components/panels/Modals';
import { RightSidebar } from './components/panels/RightSidebar';
import { TopHeader } from './components/panels/TopHeader';
import { IsometricStage } from './components/stage/IsometricStage';
import {
  useViewportMode,
  useVisualViewportCssVars,
  type ViewportMode,
} from './hooks/useViewportMode';
import {
  useWorkspaceActions,
  useWorkspaceSelector,
  WorkspaceProvider,
  type WorkspaceStore,
} from './store/workspaceStore';

const DesktopShell: React.FC = () => (
  <div
    data-testid="desktop-shell"
    className="flex-1 min-h-0 w-full max-w-full flex flex-col overflow-hidden"
  >
    <TopHeader />
    <div
      className="flex-1 min-h-0 p-2.5 sm:p-3.5 overflow-hidden flex safe-area-x"
      style={{
        paddingBottom: 'max(0.625rem, calc(0.5rem + env(safe-area-inset-bottom, 0px)))',
      }}
    >
      <div
        className="w-full h-full min-h-0 rounded-[24px] flex overflow-hidden border relative shadow-inner"
        style={{ background: 'var(--bg-shell)', borderColor: 'var(--border-col)' }}
      >
        <LeftSidebar />
        <IsometricStage />
        <RightSidebar />
      </div>
    </div>
    <WorkspaceModals viewportMode="desktop" />
  </div>
);

const WorkspaceShell: React.FC<{ viewportModeOverride?: ViewportMode }> = ({
  viewportModeOverride,
}) => {
  const theme = useWorkspaceSelector((s) => s.theme);
  const freeze = useWorkspaceSelector((s) => s.freeze);
  const actions = useWorkspaceActions();
  useVisualViewportCssVars();
  const detectedMode = useViewportMode();
  const viewportMode = viewportModeOverride ?? detectedMode;

  useEffect(() => {
    document.body.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (freeze) {
      document.body.setAttribute('data-freeze', 'true');
    } else {
      document.body.removeAttribute('data-freeze');
    }
  }, [freeze]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        actions.closeAllOverlays();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [actions]);

  return viewportMode === 'mobile' ? <MobileShell /> : <DesktopShell />;
};

export const App: React.FC<{
  store?: WorkspaceStore;
  viewportMode?: ViewportMode;
}> = ({ store, viewportMode }) => (
  <WorkspaceProvider store={store}>
    <WorkspaceShell viewportModeOverride={viewportMode} />
  </WorkspaceProvider>
);
