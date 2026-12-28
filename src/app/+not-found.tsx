import { Redirect } from 'expo-router';

/** An address that doesn't exist, such as an old link, leads to the library. */
export default function NotFound() {
  return <Redirect href="/" />;
}
