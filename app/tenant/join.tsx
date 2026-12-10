import { Redirect } from "expo-router";

/** Join form lives on search — redirect legacy route. */
export default function JoinScreen() {
  return <Redirect href="/tenant/search" />;
}
