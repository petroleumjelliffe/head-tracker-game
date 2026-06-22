import numpy as np
import pytest
from detector import CameraConfig, apply_calibration_offsets, estimate_fx_from_detection

def test_apply_calibration_offsets_centers_on_screen():
    """Tag directly below camera center → x offset should be near 0."""
    result = apply_calibration_offsets(
        tx=0.0, ty=20.0, tz=60.0,
        camera_to_screen_x_cm=0.0,
        camera_to_screen_y_cm=15.0,
        tag_to_eye_y_cm=10.0,
        tag_to_eye_z_cm=2.0,
    )
    assert result["eye_x"] == pytest.approx(0.0)
    # ty=20, tag_eye_y=10 → eye_y_cam=30; screen_center_y=15 → rel_y=15 below center → scene_y=-15
    assert result["eye_y"] == pytest.approx(-15.0)
    assert result["eye_z"] == pytest.approx(62.0)  # 60 + 2

def test_apply_calibration_offsets_left_offset():
    """Tag 10cm left of camera center."""
    result = apply_calibration_offsets(
        tx=-10.0, ty=20.0, tz=60.0,
        camera_to_screen_x_cm=0.0,
        camera_to_screen_y_cm=15.0,
        tag_to_eye_y_cm=10.0,
        tag_to_eye_z_cm=0.0,
    )
    assert result["eye_x"] == pytest.approx(-10.0)

def test_estimate_fx_from_detection():
    """fx = pixel_width * distance_cm / tag_size_cm."""
    fx = estimate_fx_from_detection(
        pixel_width=120.0,
        distance_cm=50.0,
        tag_size_cm=8.9,
    )
    assert fx == pytest.approx(120.0 * 50.0 / 8.9, rel=1e-4)

def test_camera_config_defaults():
    config = CameraConfig(image_width=640, image_height=480, tag_size_m=0.089)
    assert config.cx == pytest.approx(320.0)
    assert config.cy == pytest.approx(240.0)
    assert config.tag_size_m == 0.089
