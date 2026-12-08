import '../../core/widgets/web_ui.dart';
import '../../features/auth/domain/auth_user.dart';
import 'navigation.dart';

/// "Home / Group / Page", derived from the menu exactly like the web's PageHeader.
List<Breadcrumb> autoBreadcrumbs(AuthUser? user, String path, String title) {
  final trail = <Breadcrumb>[const Breadcrumb('Home', '/dashboard')];
  if (path == '/dashboard') return [...trail, const Breadcrumb('Overview')];
  final leaf = user == null ? null : findNavLeaf(navSections, user.role, path);
  if (leaf?.group != null && leaf!.group != leaf.label) trail.add(Breadcrumb(leaf.group!));
  if (leaf != null && leaf.path != path) trail.add(Breadcrumb(leaf.label, leaf.path));
  trail.add(Breadcrumb(leaf != null && leaf.path == path ? leaf.label : title));
  return trail;
}
