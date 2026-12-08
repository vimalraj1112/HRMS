import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../core/widgets/avatar.dart';
import '../../core/widgets/dialogs.dart';
import '../../features/auth/domain/auth_user.dart';
import '../../features/auth/presentation/session_controller.dart';
import '../../features/notifications/data/notification_repository.dart';
import '../theme/app_colors.dart';
import 'navigation.dart';

/// The web app's layout on a phone: a white top bar (☰, company brand, help,
/// notifications, account menu) and the same sidebar menu in a drawer.
class AppShell extends ConsumerStatefulWidget {
  const AppShell({super.key, required this.child, required this.location, this.platform = false});

  final Widget child;
  final String location;
  final bool platform;

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  final _scaffoldKey = GlobalKey<ScaffoldState>();

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    if (user == null) return const SizedBox.shrink();
    final sections = widget.platform ? platformSections : navSections;
    final unread = widget.platform ? 0 : (ref.watch(unreadNotificationsProvider).value ?? 0);

    return Scaffold(
      key: _scaffoldKey,
      backgroundColor: AppColors.slate50,
      drawer: _Sidebar(user: user, sections: sections, location: widget.location, platform: widget.platform),
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(64),
        child: Container(
          decoration: const BoxDecoration(color: AppColors.white, border: Border(bottom: BorderSide(color: Color(0xCCE2E8F0)))),
          child: SafeArea(
            bottom: false,
            child: SizedBox(
              height: 64,
              child: Row(
                children: [
                  const SizedBox(width: 8),
                  _IconButton(icon: Icons.menu_rounded, tooltip: 'Open navigation', size: 22, onTap: () => _scaffoldKey.currentState?.openDrawer()),
                  const SizedBox(width: 4),
                  Expanded(child: _Brand(user: user, platform: widget.platform)),
                  if (!widget.platform) ...[
                    _IconButton(icon: Icons.help_outline_rounded, tooltip: 'Help center', onTap: () => context.go('/help')),
                    _IconButton(
                      icon: Icons.notifications_none_rounded,
                      tooltip: unread > 0 ? 'Notifications, $unread unread' : 'Notifications',
                      badge: unread,
                      onTap: () => context.go('/notifications'),
                    ),
                  ],
                  const SizedBox(width: 6),
                  _AccountMenu(user: user, platform: widget.platform),
                  const SizedBox(width: 12),
                ],
              ),
            ),
          ),
        ),
      ),
      body: widget.child,
    );
  }
}

class _IconButton extends StatelessWidget {
  const _IconButton({required this.icon, required this.tooltip, required this.onTap, this.badge = 0, this.size = 19});

  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  final int badge;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(8),
        child: SizedBox(
          width: 40,
          height: 40,
          child: Center(
            child: Badge(
              isLabelVisible: badge > 0,
              backgroundColor: AppColors.rose600,
              label: Text(badge > 99 ? '99+' : '$badge', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600)),
              child: Icon(icon, size: size, color: AppColors.slate500),
            ),
          ),
        ),
      ),
    );
  }
}

/// Company logo (or its initials on brand green) and name, linking home.
class _Brand extends StatelessWidget {
  const _Brand({required this.user, required this.platform});

  final AuthUser user;
  final bool platform;

  @override
  Widget build(BuildContext context) {
    final name = platform ? null : user.company?.name;
    return GestureDetector(
      onTap: () => context.go(platform ? '/platform' : '/dashboard'),
      behavior: HitTestBehavior.opaque,
      child: Row(
        children: [
          if (name != null)
            CompanyLogo(name: name, logoPath: user.company?.logoUrl, size: 32)
          else
            Container(
              width: 32,
              height: 32,
              alignment: Alignment.center,
              decoration: BoxDecoration(color: AppColors.brand600, borderRadius: BorderRadius.circular(8)),
              child: const Text('SL', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: AppColors.white)),
            ),
          const SizedBox(width: 10),
          Flexible(
            child: name != null
                ? Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, letterSpacing: -0.2, color: AppColors.slate900))
                : const Text.rich(
                    TextSpan(
                      children: [
                        TextSpan(text: 'SuperLink'),
                        TextSpan(text: ' HR', style: TextStyle(color: AppColors.brand600)),
                      ],
                    ),
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600, letterSpacing: -0.2, color: AppColors.slate900),
                  ),
          ),
        ],
      ),
    );
  }
}

Future<void> _signOut(BuildContext context, WidgetRef ref, {bool everywhere = false}) async {
  await ref.read(sessionControllerProvider.notifier).signOut(everywhere: everywhere, notice: everywhere ? 'Signed out of all devices' : null);
}

/// The avatar menu: name, email, role, then My profile / Change password / Help, then sign out.
class _AccountMenu extends ConsumerWidget {
  const _AccountMenu({required this.user, required this.platform});

  final AuthUser user;
  final bool platform;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final employee = user.employee;
    return PopupMenuButton<String>(
      tooltip: 'Account menu',
      offset: const Offset(0, 48),
      constraints: const BoxConstraints(minWidth: 256, maxWidth: 256),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12), side: const BorderSide(color: AppColors.slate200)),
      color: AppColors.white,
      elevation: 8,
      onSelected: (value) async {
        switch (value) {
          case 'profile':
            context.go('/profile');
          case 'password':
            await context.push('/change-password');
          case 'help':
            context.go('/help');
          case 'signout':
            await _signOut(context, ref);
          case 'signout-all':
            final ok = await confirmAction(
              context,
              title: 'Sign out of all devices?',
              message: 'This ends your session on every phone and browser, including this one.',
              confirmLabel: 'Sign out everywhere',
              destructive: true,
            );
            if (ok && context.mounted) await _signOut(context, ref, everywhere: true);
        }
      },
      itemBuilder: (context) => [
        PopupMenuItem<String>(
          enabled: false,
          padding: EdgeInsets.zero,
          child: Container(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: AppColors.slate100))),
            child: Row(
              children: [
                PersonAvatar(firstName: employee?.firstName ?? user.email, lastName: employee?.lastName, photoUrl: employee?.profilePhotoUrl, size: 36),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(user.displayName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                      Text(user.email, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: AppColors.slate500)),
                      const SizedBox(height: 2),
                      Text(
                        platform ? 'Platform administrator' : prettyRole(user.role),
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: AppColors.brand700),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        if (!platform) _item('profile', Icons.person_outline_rounded, 'My profile'),
        _item('password', Icons.key_outlined, 'Change password'),
        if (!platform) _item('help', Icons.support_outlined, 'Help center'),
        const PopupMenuDivider(height: 1),
        _item('signout', Icons.logout_rounded, 'Sign out'),
        _item('signout-all', Icons.devices_other_rounded, 'Sign out of all devices', danger: true),
      ],
      child: Padding(
        padding: const EdgeInsets.all(2),
        child: PersonAvatar(firstName: employee?.firstName ?? user.email, lastName: employee?.lastName, photoUrl: employee?.profilePhotoUrl, size: 36),
      ),
    );
  }

  PopupMenuItem<String> _item(String value, IconData icon, String label, {bool danger = false}) => PopupMenuItem<String>(
    value: value,
    height: 40,
    child: Row(
      children: [
        Icon(icon, size: 16, color: danger ? const Color(0xFFFB7185) : AppColors.slate400),
        const SizedBox(width: 10),
        Text(label, style: TextStyle(fontSize: 14, color: danger ? AppColors.rose600 : AppColors.slate700)),
      ],
    ),
  );
}

/// The sidebar, as on the web: brand header, sections with uppercase titles,
/// links and expandable groups, and the signed-in user at the bottom.
class _Sidebar extends ConsumerStatefulWidget {
  const _Sidebar({required this.user, required this.sections, required this.location, required this.platform});

  final AuthUser user;
  final List<NavSection> sections;
  final String location;
  final bool platform;

  @override
  ConsumerState<_Sidebar> createState() => _SidebarState();
}

class _SidebarState extends ConsumerState<_Sidebar> {
  late final Set<String> _open = {
    ?findNavLeaf(widget.sections, widget.platform ? '*' : widget.user.role, widget.location)?.group,
  };

  void _go(String path) {
    Navigator.of(context).pop();
    context.go(path);
  }

  @override
  Widget build(BuildContext context) {
    final role = widget.platform ? '*' : widget.user.role;
    final sections = visibleSections(widget.sections, role);
    final current = findNavLeaf(widget.sections, role, widget.location)?.path;
    final employee = widget.user.employee;

    return Drawer(
      width: 256,
      backgroundColor: AppColors.white,
      shape: const RoundedRectangleBorder(),
      child: SafeArea(
        child: Column(
          children: [
            Container(
              height: 64,
              padding: const EdgeInsets.only(left: 20, right: 8),
              decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: AppColors.slate100))),
              child: Row(
                children: [
                  Expanded(child: _Brand(user: widget.user, platform: widget.platform)),
                  _IconButton(icon: Icons.close_rounded, tooltip: 'Close navigation', size: 20, onTap: () => Navigator.of(context).pop()),
                ],
              ),
            ),
            Expanded(
              child: ListView(
                padding: const EdgeInsets.fromLTRB(12, 20, 12, 24),
                children: [
                  for (final section in sections) ...[
                    Padding(
                      padding: const EdgeInsets.fromLTRB(12, 0, 12, 6),
                      child: Text(
                        section.title.toUpperCase(),
                        style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: 0.9, color: AppColors.slate400),
                      ),
                    ),
                    for (final entry in section.entries)
                      if (entry is NavGroup)
                        _GroupTile(
                          group: entry,
                          open: _open.contains(entry.label),
                          current: current,
                          onToggle: () => setState(() => _open.contains(entry.label) ? _open.remove(entry.label) : _open.add(entry.label)),
                          onSelect: _go,
                        )
                      else if (entry is NavItem)
                        _LinkTile(item: entry, active: entry.path == current, onTap: () => _go(entry.path)),
                    const SizedBox(height: 20),
                  ],
                ],
              ),
            ),
            Container(
              padding: const EdgeInsets.all(12),
              decoration: const BoxDecoration(border: Border(top: BorderSide(color: AppColors.slate100))),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(color: AppColors.slate50, borderRadius: BorderRadius.circular(12)),
                child: Row(
                  children: [
                    PersonAvatar(firstName: employee?.firstName ?? widget.user.email, lastName: employee?.lastName, photoUrl: employee?.profilePhotoUrl, size: 30),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(widget.user.displayName, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                          Text(
                            widget.platform ? 'Platform administrator' : prettyRole(widget.user.role),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontSize: 11, color: AppColors.slate500),
                          ),
                        ],
                      ),
                    ),
                    Tooltip(
                      message: 'Sign out',
                      child: InkWell(
                        borderRadius: BorderRadius.circular(6),
                        onTap: () {
                          Navigator.of(context).pop();
                          _signOut(context, ref);
                        },
                        child: const Padding(padding: EdgeInsets.all(6), child: Icon(Icons.logout_rounded, size: 16, color: AppColors.slate400)),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _LinkTile extends StatelessWidget {
  const _LinkTile({required this.item, required this.active, required this.onTap});

  final NavItem item;
  final bool active;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 2),
      child: Material(
        color: active ? AppColors.brand50 : Colors.transparent,
        borderRadius: BorderRadius.circular(8),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(8),
          child: SizedBox(
            height: 38,
            child: Row(
              children: [
                Container(width: 3, height: 24, decoration: BoxDecoration(color: active ? AppColors.brand600 : Colors.transparent, borderRadius: const BorderRadius.horizontal(right: Radius.circular(3)))),
                const SizedBox(width: 9),
                Icon(item.icon ?? Icons.circle_outlined, size: 18, color: active ? AppColors.brand600 : AppColors.slate400),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    item.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 13.5, fontWeight: active ? FontWeight.w600 : FontWeight.w500, color: active ? AppColors.brand700 : AppColors.slate600),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _GroupTile extends StatelessWidget {
  const _GroupTile({required this.group, required this.open, required this.current, required this.onToggle, required this.onSelect});

  final NavGroup group;
  final bool open;
  final String? current;
  final VoidCallback onToggle;
  final ValueChanged<String> onSelect;

  @override
  Widget build(BuildContext context) {
    final containsCurrent = group.children.any((child) => child.path == current);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        InkWell(
          onTap: onToggle,
          borderRadius: BorderRadius.circular(8),
          child: SizedBox(
            height: 38,
            child: Row(
              children: [
                const SizedBox(width: 12),
                Icon(group.icon, size: 18, color: containsCurrent ? AppColors.brand600 : AppColors.slate400),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    group.label,
                    style: TextStyle(fontSize: 13.5, fontWeight: containsCurrent ? FontWeight.w600 : FontWeight.w500, color: containsCurrent ? AppColors.slate900 : AppColors.slate600),
                  ),
                ),
                AnimatedRotation(
                  turns: open ? 0.5 : 0,
                  duration: const Duration(milliseconds: 200),
                  child: const Icon(Icons.expand_more_rounded, size: 18, color: AppColors.slate400),
                ),
                const SizedBox(width: 10),
              ],
            ),
          ),
        ),
        if (open)
          Container(
            margin: const EdgeInsets.only(left: 21, top: 2, bottom: 2),
            padding: const EdgeInsets.only(left: 12),
            decoration: const BoxDecoration(border: Border(left: BorderSide(color: AppColors.slate200))),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final child in group.children)
                  Padding(
                    padding: const EdgeInsets.symmetric(vertical: 1),
                    child: Material(
                      color: child.path == current ? AppColors.brand50 : Colors.transparent,
                      borderRadius: BorderRadius.circular(6),
                      child: InkWell(
                        onTap: () => onSelect(child.path),
                        borderRadius: BorderRadius.circular(6),
                        child: Container(
                          height: 34,
                          padding: const EdgeInsets.symmetric(horizontal: 10),
                          alignment: Alignment.centerLeft,
                          child: Text(
                            child.label,
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: child.path == current ? FontWeight.w600 : FontWeight.w400,
                              color: child.path == current ? AppColors.brand700 : AppColors.slate500,
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}
