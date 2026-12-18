import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { BackHandler, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { CustomerAuthProvider, useCustomerAuth } from "./src/auth/CustomerAuthProvider";
import { I18nProvider, useI18n } from "./src/i18n/I18nProvider";
import { BoardsScreen } from "./src/screens/BoardsScreen";
import { NewProjectScreen } from "./src/screens/NewProjectScreen";
import { ProjectsScreen } from "./src/screens/ProjectsScreen";
import { ProjectWorkspace } from "./src/screens/ProjectWorkspace";
import { SignInScreen } from "./src/screens/SignInScreen";
import { BoardsProvider } from "./src/state/BoardsProvider";
import { PlannerProvider } from "./src/state/PlannerProvider";
import { Loading } from "./src/ui/components";
import { ThemeProvider, useTheme } from "./src/ui/ThemeProvider";

type Route = { name: "projects" } | { name: "new" } | { name: "project"; id: string } | { name: "boards" };

function SignedIn() {
  const [route, setRoute] = useState<Route>({ name: "projects" });
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (route.name === "projects") return false;
      setRoute({ name: "projects" });
      return true;
    });
    return () => sub.remove();
  }, [route]);
  if (route.name === "new") return <NewProjectScreen onCreated={(id) => setRoute({ name: "project", id })} onCancel={() => setRoute({ name: "projects" })} />;
  if (route.name === "boards") return <BoardsScreen onBack={() => setRoute({ name: "projects" })} />;
  if (route.name === "project") return <ProjectWorkspace projectId={route.id} onBack={() => setRoute({ name: "projects" })} />;
  return <ProjectsScreen onOpen={(id) => setRoute({ name: "project", id })} onNew={() => setRoute({ name: "new" })} onBoards={() => setRoute({ name: "boards" })} />;
}

function Root() {
  const { session, restoring } = useCustomerAuth();
  const { t } = useI18n();
  if (restoring) return <Loading text={t("common.loading")} />;
  if (!session) return <SignInScreen />;
  return (
    <PlannerProvider>
      <BoardsProvider>
        <SignedIn />
      </BoardsProvider>
    </PlannerProvider>
  );
}

/**
 * GoPanda Vision (repo gopanda-ai-planner): plan a renovation, measure or draw rooms, redesign them with AI, furnish them
 * in 2D/3D, collect ideas on design boards, publish Panda Anbud requests.
 */
export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <Shell />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

/** Status bar, safe area and background follow the theme (light or dark). */
function Shell() {
  const { colors, scheme } = useTheme();
  return (
    <>
      <StatusBar style={scheme === "dark" ? "light" : "dark"} />
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={["top", "left", "right"]}>
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <I18nProvider>
            <CustomerAuthProvider>
              <Root />
            </CustomerAuthProvider>
          </I18nProvider>
        </View>
      </SafeAreaView>
    </>
  );
}
