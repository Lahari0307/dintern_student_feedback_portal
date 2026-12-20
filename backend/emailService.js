
const nodemailer = require("nodemailer");

const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

// Send OTP verification email
async function sendOTPEmail(email, otp, purpose = "verify your account") {
    const mailOptions = {
        from: `"Feedback Studio" <${process.env.EMAIL_USER}>`,
        to: email,
        subject: "Your Feedback Studio Verification Code",
        text: `Your OTP to ${purpose} is ${otp}. It expires in 5 minutes. Do not share this code with anyone.`,
        html: `
            <div style="font-family: Arial, sans-serif; max-width: 520px; margin: auto; padding: 30px; background: #f4f8ff; border-radius: 16px;">
                <h2 style="color: #315b91;">Feedback Studio</h2>
                <p>Hello!</p>
                <p>Use the verification code below to ${purpose}:</p>
                <div style="background: white; padding: 20px; text-align: center; border-radius: 12px; letter-spacing: 8px; font-size: 30px; font-weight: bold; color: #315b91;">
                    ${otp}
                </div>
                <p>This code expires in <strong>5 minutes</strong>.</p>
                <p style="color: #777; font-size: 13px;">Please do not share this code with anyone. If you did not request it, you can ignore this email.</p>
                <p>Regards,<br><strong>Feedback Studio Team</strong></p>
            </div>
        `
    };

    return transporter.sendMail(mailOptions);
}

module.exports = { sendOTPEmail };
