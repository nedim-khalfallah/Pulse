using System.Windows;
using System.Windows.Controls;

namespace Pulse.Setup.UI.Views;

public partial class DoneView : UserControl
{
    public DoneView() => InitializeComponent();

    // Only navigation/window management allowed in code-behind
    private void CloseBtn_Click(object sender, RoutedEventArgs e) =>
        Window.GetWindow(this)?.Close();
}
