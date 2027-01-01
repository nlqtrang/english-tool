import { render } from "preact";
import { startBackground } from "./background";
import { Add } from "./pages/Add";
import { CardEdit } from "./pages/CardEdit";
import { Cards } from "./pages/Cards";
import { Review } from "./pages/Review";
import { Sets } from "./pages/Sets";
import { Settings } from "./pages/Settings";
import { useRoute } from "./router";
import { AppContext, createApp, type App } from "./state/app";
import { Layout } from "./ui/Layout";
import "./ui/styles.css";

function Page() {
  const route = useRoute();
  switch (route.page) {
    case "review":
      return <Layout route={route}><Review filter={route.filter} /></Layout>;
    case "cards":
      return <Layout route={route}><Cards /></Layout>;
    case "card":
      return <Layout route={route}><CardEdit id={route.id} /></Layout>;
    case "add":
      return <Layout route={route}><Add /></Layout>;
    case "sets":
      return <Layout route={route}><Sets /></Layout>;
    case "settings":
      return <Layout route={route}><Settings /></Layout>;
  }
}

function Root({ app }: { app: App }) {
  return (
    <AppContext.Provider value={app}>
      <Page />
    </AppContext.Provider>
  );
}

async function main() {
  const root = document.getElementById("app");
  if (!root) return;
  const app = await createApp();
  render(<Root app={app} />, root);
  startBackground(app);
}

void main();
