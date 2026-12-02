import { useQuery, useQueryClient } from "@tanstack/react-query";

import Button from "../../../components/ui/Button";
import { useApiMutation } from "../../../lib/useApiMutation";
import { disablePush, enablePush, getPushState, type PushState } from "../push";

const EXPLANATIONS: Record<PushState, string> = {
  on: "This device receives alerts even when SimpliField is closed.",
  off: "Get an alert on this device when you are assigned work or something needs attention.",
  blocked: "Notifications are blocked. Allow them in your browser's site settings, then reload.",
  unsupported:
    "This browser cannot receive push notifications. On iPhone or iPad, add SimpliField to the Home Screen first.",
  unconfigured: "Push notifications are not set up on this server yet. Ask your administrator.",
};

export default function PushSettings() {
  const queryClient = useQueryClient();
  const state = useQuery({ queryKey: ["push-state"], queryFn: getPushState });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["push-state"] });
  const enable = useApiMutation({
    mutationFn: enablePush,
    success: "Push notifications are on",
    onSuccess: refresh,
  });
  const disable = useApiMutation({
    mutationFn: disablePush,
    success: "Push notifications are off",
    onSuccess: refresh,
  });
  const value = state.data;

  return (
    <div className="ui-callout">
      <div>
        <strong>
          Push notifications{" "}
          {value === "on" && <span className="ui-badge ui-badge-active">On</span>}
        </strong>
        <p>
          {state.isError
            ? "Unable to check notification settings."
            : value
              ? EXPLANATIONS[value]
              : "Checking this browser…"}
        </p>
      </div>
      {value === "off" && (
        <Button disabled={enable.isPending} onClick={() => enable.mutate()}>
          Turn on
        </Button>
      )}
      {value === "on" && (
        <Button variant="secondary" disabled={disable.isPending} onClick={() => disable.mutate()}>
          Turn off
        </Button>
      )}
    </div>
  );
}
