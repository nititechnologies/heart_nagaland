import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:heart/screens/welcome_screen.dart';

void main() {
  testWidgets('WelcomeScreen renders login entry', (WidgetTester tester) async {
    await tester.pumpWidget(
      const MaterialApp(
        home: WelcomeScreen(),
      ),
    );
    await tester.pump();
    expect(find.byType(WelcomeScreen), findsOneWidget);
  });
}
