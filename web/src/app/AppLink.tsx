import { Link, useLocation } from "react-router-dom";
import type { LinkProps } from "react-router-dom";

/** Keep region/method/mask/lang/theme on every in-app hop. */
export function AppLink({ to, ...rest }: LinkProps) {
  const location = useLocation();
  const dest =
    typeof to === "string"
      ? { pathname: to, search: location.search }
      : { search: location.search, ...to };
  return <Link to={dest} viewTransition {...rest} />;
}
