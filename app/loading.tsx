import NavigationStatus from "@/components/NavigationStatus";
import SiteHeader from "@/components/SiteHeader";

export default function Loading() {
  return <>
    <SiteHeader active="loading" />
    <main className="dashboard-main route-loading" data-route-loading aria-busy="true">
      <NavigationStatus pending />
      <div>
        <span className="route-loading-spinner" aria-hidden="true" />
        <h1>Loading page…</h1>
        <p>Your next view will be ready shortly.</p>
      </div>
    </main>
  </>;
}
