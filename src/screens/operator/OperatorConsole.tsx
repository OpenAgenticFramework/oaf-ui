// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 AInvirion - Xpertians

/**
 * **The operator console by address** (oaf-ui#127): which section of `Server` (`OperatorFrame`) a path
 * under `/operator` opens. Loaded with its route, so none of the operator's pages, opened by one
 * person per installation, is in everybody's first load.
 *
 * An address under `/operator` that is no section opens Health, the frame's first section, the way an
 * unknown Settings address opens General.
 *
 * The App routes here only for the operator; anybody else who opens one of these addresses falls
 * through to Home and no operator read ever starts.
 */
import Directory from "./Directory";
import EgressAllowlist from "./EgressAllowlist";
import EmailDelivery from "./EmailDelivery";
import { operatorSection } from "./OperatorFrame";
import PlatformHealth from "./PlatformHealth";
import PublicOrigins from "./PublicOrigins";
import RunCap from "./RunCap";
import SignUpPolicy from "./SignUpPolicy";
import Telemetry from "./Telemetry";
import TrustPolicy from "./TrustPolicy";
import Maintenance from "./UpgradeCheck";
import VaultKeys from "./VaultKeys";

export default function OperatorConsole({ path }: { path: string }) {
  switch (operatorSection(path) ?? "health") {
    case "health":
      return <PlatformHealth />;
    case "maintenance":
      return <Maintenance />;
    case "run_limits":
      return <RunCap />;
    case "telemetry":
      return <Telemetry />;
    case "trust":
      return <TrustPolicy />;
    case "sign_up":
      return <SignUpPolicy />;
    case "addresses":
      return <PublicOrigins />;
    case "email":
      return <EmailDelivery />;
    case "egress":
      return <EgressAllowlist />;
    case "keys":
      return <VaultKeys />;
    case "workspaces":
      return <Directory key="workspaces" view="workspaces" />;
    case "users":
      return <Directory key="users" view="users" />;
  }
}
