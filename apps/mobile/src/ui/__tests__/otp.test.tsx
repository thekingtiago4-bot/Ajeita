import { fireEvent, screen } from '@testing-library/react-native';
import { renderWithTheme } from '@/test-utils';
import { OtpInput } from '../OtpInput';

describe('OtpInput', () => {
  it('keeps only digits and caps at 6', async () => {
    const onChange = jest.fn();
    await renderWithTheme(<OtpInput value="" onChange={onChange} autoFocus={false} />);
    await fireEvent.changeText(screen.getByTestId('otp-input'), '12a3-45678');
    expect(onChange).toHaveBeenCalledWith('123456');
  });

  it('enables Android SMS autofill', async () => {
    await renderWithTheme(<OtpInput value="" onChange={jest.fn()} autoFocus={false} />);
    expect(screen.getByTestId('otp-input').props).toMatchObject({
      autoComplete: 'sms-otp',
      textContentType: 'oneTimeCode',
    });
  });
});
