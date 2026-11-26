import { _generateMetadata } from "app/_utils";

import SettingsHeader from "@calcom/features/settings/appDir/SettingsHeader";

import { FastnIntegrationsView } from "~/fastn/FastnIntegrationsView";

export const generateMetadata = async () =>
  await _generateMetadata(
    () => "Integrations",
    () => "Connect your CRM, chat and spreadsheets — powered by fastn",
    undefined,
    undefined,
    "/settings/my-account/integrations-hub"
  );

const Page = async () => (
  <SettingsHeader
    title="Integrations"
    description="Send your bookings to HubSpot or Salesforce, Slack or Teams, and Google Sheets. Connect your own accounts below."
    borderInShellHeader={true}>
    <FastnIntegrationsView />
  </SettingsHeader>
);

export default Page;
